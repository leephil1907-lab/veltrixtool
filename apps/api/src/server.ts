import "dotenv/config";
import crypto from "node:crypto";
import path from "node:path";
import express from "express";
import helmet from "helmet";
import cors from "cors";
import cookieParser from "cookie-parser";
import rateLimit from "express-rate-limit";
import argon2 from "argon2";
import { z } from "zod";
import { pool } from "./db.js";

const app = express();
const port = Number(process.env.PORT ?? 10000);
const cookieName = "veltrix_session";
const sessionDays = 14;
app.set("trust proxy", 1);
app.use(helmet());
app.use(cors({ origin: process.env.APP_ORIGIN?.split(",").map(v => v.trim()) ?? false, credentials: true }));
app.use(express.json({ limit: "32kb" }));
app.use(cookieParser());
const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: "draft-7", legacyHeaders: false });
const hashToken = (token: string) => crypto.createHash("sha256").update(token).digest("hex");

type User = { id: string; email: string; display_name: string | null; role: "customer" | "admin" };
declare global { namespace Express { interface Request { user?: User } } }

async function authenticate(req: express.Request, _res: express.Response, next: express.NextFunction) {
  try {
    const token = req.cookies?.[cookieName];
    if (!token) return next();
    const result = await pool.query(
      `select u.id, u.email, u.display_name, coalesce((select role from user_roles where user_id=u.id order by case role when 'admin' then 0 else 1 end limit 1), 'customer') as role
       from sessions s join users u on u.id=s.user_id
       where s.token_hash=$1 and s.expires_at > now() and u.disabled_at is null`,
      [hashToken(token)],
    );
    if (result.rowCount) req.user = result.rows[0] as User;
    next();
  } catch (error) { next(error); }
}
app.use(authenticate);

app.get("/api/health", async (_req, res) => {
  try { await pool.query("select 1"); res.json({ status: "ok", database: "connected" }); }
  catch { res.status(503).json({ status: "degraded", database: "unavailable" }); }
});

app.get("/api/catalogue", async (_req, res, next) => {
  try {
    const { rows } = await pool.query(
      `select p.id,p.name,p.slug,p.summary,p.price_minor,p.currency,p.cover_image_path,c.name as category
       from products p left join categories c on c.id=p.category_id
       where p.status='active' order by p.created_at desc limit 60`,
    );
    res.json({ products: rows });
  } catch (e) { next(e); }
});

app.post("/api/auth/register", authLimiter, async (req, res, next) => {
  try {
    const input = z.object({ email: z.string().email().max(254), password: z.string().min(12).max(128), displayName: z.string().trim().min(2).max(80) }).parse(req.body);
    const passwordHash = await argon2.hash(input.password, { type: argon2.argon2id });
    const client = await pool.connect();
    try {
      await client.query("begin");
      const inserted = await client.query(
        "insert into users(email,password_hash,display_name) values(lower($1),$2,$3) returning id,email,display_name",
        [input.email,passwordHash,input.displayName],
      );
      await client.query("insert into user_roles(user_id,role) values($1,'customer')", [inserted.rows[0].id]);
      await client.query("insert into profiles(user_id,username) values($1,null)", [inserted.rows[0].id]);
      await client.query("commit");
      await createSession(inserted.rows[0].id, res);
      res.status(201).json({ user: { ...inserted.rows[0], role: "customer" } });
    } catch (e) { await client.query("rollback"); throw e; } finally { client.release(); }
  } catch (e: any) {
    if (e?.code === "23505") return res.status(409).json({ error: "An account with this email already exists." });
    if (e instanceof z.ZodError) return res.status(400).json({ error: e.issues[0]?.message ?? "Invalid input" });
    next(e);
  }
});

app.post("/api/auth/login", authLimiter, async (req, res, next) => {
  try {
    const input = z.object({ email: z.string().email().max(254), password: z.string().min(1).max(128) }).parse(req.body);
    const { rows } = await pool.query("select id,email,password_hash,display_name,disabled_at from users where email=lower($1)", [input.email]);
    const user = rows[0];
    if (!user || user.disabled_at || !(await argon2.verify(user.password_hash, input.password))) return res.status(401).json({ error: "Email or password is incorrect." });
    const role = await pool.query("select role from user_roles where user_id=$1 order by case role when 'admin' then 0 else 1 end limit 1", [user.id]);
    await createSession(user.id, res);
    res.json({ user: { id:user.id,email:user.email,display_name:user.display_name,role:role.rows[0]?.role ?? "customer" } });
  } catch (e) { if (e instanceof z.ZodError) return res.status(400).json({ error: e.issues[0]?.message ?? "Invalid input" }); next(e); }
});

app.post("/api/auth/logout", async (req, res, next) => {
  try {
    const token = req.cookies?.[cookieName];
    if (token) await pool.query("delete from sessions where token_hash=$1", [hashToken(token)]);
    res.clearCookie(cookieName, { httpOnly:true, secure:process.env.NODE_ENV === "production", sameSite:"lax", path:"/" });
    res.status(204).end();
  } catch (e) { next(e); }
});
app.get("/api/auth/me", (req, res) => req.user ? res.json({ user:req.user }) : res.status(401).json({ error:"Not signed in" }));

async function createSession(userId: string, res: express.Response) {
  const token = crypto.randomBytes(32).toString("base64url");
  const expires = new Date(Date.now() + sessionDays * 86400000);
  await pool.query("insert into sessions(user_id,token_hash,expires_at) values($1,$2,$3)", [userId,hashToken(token),expires]);
  res.cookie(cookieName, token, { httpOnly:true, secure:process.env.NODE_ENV === "production", sameSite:"lax", path:"/", expires });
}

app.use(express.static(path.resolve("apps/web/dist"), { index: false, maxAge: "1h" }));
app.get("*", (req, res, next) => { if (req.path.startsWith("/api/")) return next(); res.sendFile(path.resolve("apps/web/dist/index.html")); });

app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error("API request failed", err);
  res.status(500).json({ error:"An unexpected server error occurred." });
});
app.listen(port, "0.0.0.0", () => console.log(`Veltrix API listening on ${port}`));
process.on("SIGTERM", async () => { await pool.end(); process.exit(0); });
