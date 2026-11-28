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

app.post("/api/auth/bootstrap-admin", authLimiter, async (req,res,next) => {
  try {
    if (!req.user) return res.status(401).json({error:"Sign in with the account you want to make administrator first."});
    const configured=process.env.VELTRIX_ADMIN_BOOTSTRAP_TOKEN;
    if (!configured || configured.length < 32) return res.status(503).json({error:"Administrator bootstrap is not configured. Set VELTRIX_ADMIN_BOOTSTRAP_TOKEN in Render first."});
    const input=z.object({token:z.string().min(32).max(256)}).parse(req.body);
    const expected=Buffer.from(configured); const supplied=Buffer.from(input.token);
    if (expected.length!==supplied.length || !crypto.timingSafeEqual(expected,supplied)) return res.status(403).json({error:"Invalid setup token."});
    const existing=await pool.query("select 1 from user_roles where role='admin' limit 1");
    if (existing.rowCount) return res.status(409).json({error:"An administrator has already been provisioned. Bootstrap is permanently closed."});
    await pool.query("insert into user_roles(user_id,role) values($1,'admin') on conflict do nothing",[req.user.id]);
    await audit(req.user.id,"admin.bootstrap_completed","user",req.user.id);
    res.status(201).json({message:"Administrator access granted. Sign in again to refresh your permissions."});
  } catch(e) { if(e instanceof z.ZodError)return res.status(400).json({error:e.issues[0]?.message}); next(e); }
});


async function createSession(userId: string, res: express.Response) {
  const token = crypto.randomBytes(32).toString("base64url");
  const expires = new Date(Date.now() + sessionDays * 86400000);
  await pool.query("insert into sessions(user_id,token_hash,expires_at) values($1,$2,$3)", [userId,hashToken(token),expires]);
  res.cookie(cookieName, token, { httpOnly:true, secure:process.env.NODE_ENV === "production", sameSite:"lax", path:"/", expires });
}


const requireAdmin: express.RequestHandler = (req, res, next) => {
  if (!req.user) return res.status(401).json({ error: "Sign in required." });
  if (req.user.role !== "admin") return res.status(403).json({ error: "Administrator access required." });
  next();
};
const audit = async (actorId: string, action: string, entityType: string, entityId?: string, metadata: unknown = {}) => {
  await pool.query("insert into audit_logs(actor_id,action,entity_type,entity_id,metadata) values($1,$2,$3,$4,$5)", [actorId,action,entityType,entityId ?? null,JSON.stringify(metadata)]);
};
app.get("/api/admin/overview", requireAdmin, async (_req,res,next) => {
  try {
    const [users,products,orders,revenue,tickets,payments] = await Promise.all([
      pool.query("select count(*)::int as total from users"),
      pool.query("select count(*)::int as total, count(*) filter(where status='active')::int as active from products"),
      pool.query("select count(*)::int as total, count(*) filter(where status='pending')::int as pending from orders"),
      pool.query("select coalesce(sum(amount_minor),0)::text as total from payments where status='succeeded'"),
      pool.query("select count(*)::int as open from support_tickets where status in ('open','in_progress')"),
      pool.query("select count(*)::int as pending from payments where status in ('initiated','pending')")
    ]);
    res.json({ users:users.rows[0], products:products.rows[0], orders:orders.rows[0], revenue:revenue.rows[0], tickets:tickets.rows[0], payments:payments.rows[0] });
  } catch(e) { next(e); }
});
app.get("/api/admin/products", requireAdmin, async (_req,res,next) => {
  try { const {rows}=await pool.query("select p.*,c.name as category_name from products p left join categories c on c.id=p.category_id order by p.created_at desc limit 200"); res.json({products:rows}); } catch(e){next(e);}
});
app.post("/api/admin/products", requireAdmin, async (req,res,next) => {
  try {
    const input=z.object({name:z.string().trim().min(2).max(160),slug:z.string().trim().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(180),summary:z.string().trim().min(5).max(500),description:z.string().max(20000).optional(),priceMinor:z.number().int().min(0),currency:z.string().length(3).default("USD"),categoryId:z.string().uuid().nullable().optional(),coverImagePath:z.string().max(1000).optional(),deliveryKind:z.enum(["download","service","license"]).default("download"),status:z.enum(["draft","active","archived"]).default("draft")}).parse(req.body);
    const {rows}=await pool.query("insert into products(name,slug,summary,description,price_minor,currency,category_id,cover_image_path,delivery_kind,status) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) returning *",[input.name,input.slug,input.summary,input.description ?? null,input.priceMinor,input.currency.toUpperCase(),input.categoryId ?? null,input.coverImagePath ?? null,input.deliveryKind,input.status]);
    await audit(req.user!.id,"product.created","product",rows[0].id,{name:input.name}); res.status(201).json({product:rows[0]});
  } catch(e){if(e instanceof z.ZodError)return res.status(400).json({error:e.issues[0]?.message});if((e as {code?:string})?.code==="23505")return res.status(409).json({error:"That product slug already exists."});next(e);}
});
app.patch("/api/admin/products/:id", requireAdmin, async (req,res,next) => {
  try {
    const input=z.object({name:z.string().trim().min(2).max(160).optional(),slug:z.string().trim().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(180).optional(),summary:z.string().trim().min(5).max(500).optional(),description:z.string().max(20000).nullable().optional(),priceMinor:z.number().int().min(0).optional(),currency:z.string().length(3).optional(),categoryId:z.string().uuid().nullable().optional(),coverImagePath:z.string().max(1000).nullable().optional(),deliveryKind:z.enum(["download","service","license"]).optional(),status:z.enum(["draft","active","archived"]).optional()}).parse(req.body);
    const map:Record<string,string>={name:"name",slug:"slug",summary:"summary",description:"description",priceMinor:"price_minor",currency:"currency",categoryId:"category_id",coverImagePath:"cover_image_path",deliveryKind:"delivery_kind",status:"status"};
    const entries=Object.entries(input); if(!entries.length)return res.status(400).json({error:"No changes supplied."});
    const values=entries.map(([k,v])=>k==="currency" && typeof v==="string"?v.toUpperCase():v);
    const sets=entries.map(([k],i)=>map[k]+"=$"+(i+1));
    values.push(req.params.id);
    const {rows}=await pool.query("update products set "+sets.join(",")+",updated_at=now() where id=$"+values.length+" returning *",values);
    if(!rows[0])return res.status(404).json({error:"Product not found."});
    await audit(req.user!.id,"product.updated","product",req.params.id,input);res.json({product:rows[0]});
  }catch(e){if(e instanceof z.ZodError)return res.status(400).json({error:e.issues[0]?.message});next(e);}
});
app.get("/api/admin/categories",requireAdmin,async(_req,res,next)=>{try{const {rows}=await pool.query("select c.*,count(p.id)::int as product_count from categories c left join products p on p.category_id=c.id group by c.id order by c.sort_order,c.name");res.json({categories:rows});}catch(e){next(e);}});
app.post("/api/admin/categories",requireAdmin,async(req,res,next)=>{try{const v=z.object({name:z.string().trim().min(2).max(100),slug:z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),description:z.string().max(1000).optional()}).parse(req.body);const {rows}=await pool.query("insert into categories(name,slug,description) values($1,$2,$3) returning *",[v.name,v.slug,v.description??null]);await audit(req.user!.id,"category.created","category",rows[0].id,v);res.status(201).json({category:rows[0]});}catch(e){if(e instanceof z.ZodError)return res.status(400).json({error:e.issues[0]?.message});next(e);}});

app.patch("/api/admin/categories/:id",requireAdmin,async(req,res,next)=>{try{const v=z.object({name:z.string().trim().min(2).max(100).optional(),description:z.string().max(1000).nullable().optional(),isVisible:z.boolean().optional(),sortOrder:z.number().int().min(0).optional()}).parse(req.body);const map:Record<string,string>={name:"name",description:"description",isVisible:"is_visible",sortOrder:"sort_order"};const entries=Object.entries(v);if(!entries.length)return res.status(400).json({error:"No changes supplied."});const vals=entries.map(([,x])=>x);const sets=entries.map(([k],i)=>map[k]+"=$"+(i+1));vals.push(req.params.id);const {rows}=await pool.query("update categories set "+sets.join(",")+" where id=$"+vals.length+" returning *",vals);if(!rows[0])return res.status(404).json({error:"Category not found."});await audit(req.user!.id,"category.updated","category",req.params.id,v);res.json({category:rows[0]});}catch(e){if(e instanceof z.ZodError)return res.status(400).json({error:e.issues[0]?.message});next(e);}});
app.patch("/api/admin/announcements/:id",requireAdmin,async(req,res,next)=>{try{const v=z.object({title:z.string().trim().min(2).max(180).optional(),body:z.string().trim().min(2).max(10000).optional(),status:z.enum(["draft","published","archived"]).optional(),startsAt:z.string().datetime().nullable().optional(),endsAt:z.string().datetime().nullable().optional()}).parse(req.body);const map:Record<string,string>={title:"title",body:"body",status:"status",startsAt:"starts_at",endsAt:"ends_at"};const entries=Object.entries(v);if(!entries.length)return res.status(400).json({error:"No changes supplied."});const vals=entries.map(([,x])=>x);const sets=entries.map(([k],i)=>map[k]+"=$"+(i+1));vals.push(req.params.id);const {rows}=await pool.query("update announcements set "+sets.join(",")+",updated_at=now() where id=$"+vals.length+" returning *",vals);if(!rows[0])return res.status(404).json({error:"Announcement not found."});await audit(req.user!.id,"announcement.updated","announcement",req.params.id,v);res.json({announcement:rows[0]});}catch(e){if(e instanceof z.ZodError)return res.status(400).json({error:e.issues[0]?.message});next(e);}});
app.get("/api/admin/users",requireAdmin,async(_req,res,next)=>{try{const {rows}=await pool.query("select u.id,u.email,u.display_name,u.disabled_at,u.email_verified_at,u.created_at,array_agg(ur.role) as roles from users u left join user_roles ur on ur.user_id=u.id group by u.id order by u.created_at desc limit 250");res.json({users:rows});}catch(e){next(e);}});
app.patch("/api/admin/users/:id",requireAdmin,async(req,res,next)=>{try{const v=z.object({disabled:z.boolean()}).parse(req.body);if(req.params.id===req.user!.id&&v.disabled)return res.status(400).json({error:"You cannot disable your own administrator account."});const {rows}=await pool.query("update users set disabled_at=case when $2 then coalesce(disabled_at,now()) else null end,updated_at=now() where id=$1 returning id,email,disabled_at",[req.params.id,v.disabled]);if(!rows[0])return res.status(404).json({error:"User not found."});if(v.disabled)await pool.query("delete from sessions where user_id=$1",[req.params.id]);await audit(req.user!.id,v.disabled?"user.disabled":"user.enabled","user",req.params.id);res.json({user:rows[0]});}catch(e){if(e instanceof z.ZodError)return res.status(400).json({error:e.issues[0]?.message});next(e);}});
app.get("/api/admin/orders",requireAdmin,async(_req,res,next)=>{try{const {rows}=await pool.query("select o.*,u.email,count(oi.id)::int as item_count from orders o join users u on u.id=o.user_id left join order_items oi on oi.order_id=o.id group by o.id,u.email order by o.created_at desc limit 250");res.json({orders:rows});}catch(e){next(e);}});
app.patch("/api/admin/orders/:id",requireAdmin,async(req,res,next)=>{try{const v=z.object({status:z.enum(["pending","paid","fulfilled","cancelled","refunded"])}).parse(req.body);const {rows}=await pool.query("update orders set status=$2,updated_at=now() where id=$1 returning *",[req.params.id,v.status]);if(!rows[0])return res.status(404).json({error:"Order not found."});await audit(req.user!.id,"order.status_changed","order",req.params.id,{status:v.status});res.json({order:rows[0]});}catch(e){if(e instanceof z.ZodError)return res.status(400).json({error:e.issues[0]?.message});next(e);}});
app.get("/api/admin/payments",requireAdmin,async(_req,res,next)=>{try{const {rows}=await pool.query("select p.*,u.email from payments p join users u on u.id=p.user_id order by p.created_at desc limit 250");res.json({payments:rows});}catch(e){next(e);}});
app.get("/api/admin/support",requireAdmin,async(_req,res,next)=>{try{const {rows}=await pool.query("select t.*,u.email,(select count(*)::int from support_messages m where m.ticket_id=t.id) as message_count from support_tickets t join users u on u.id=t.user_id order by t.updated_at desc limit 250");res.json({tickets:rows});}catch(e){next(e);}});
app.patch("/api/admin/support/:id",requireAdmin,async(req,res,next)=>{try{const v=z.object({status:z.enum(["open","in_progress","resolved","closed"])}).parse(req.body);const {rows}=await pool.query("update support_tickets set status=$2,updated_at=now() where id=$1 returning *",[req.params.id,v.status]);if(!rows[0])return res.status(404).json({error:"Ticket not found."});await audit(req.user!.id,"support.status_changed","support_ticket",req.params.id,{status:v.status});res.json({ticket:rows[0]});}catch(e){if(e instanceof z.ZodError)return res.status(400).json({error:e.issues[0]?.message});next(e);}});
app.get("/api/admin/pages",requireAdmin,async(_req,res,next)=>{try{const {rows}=await pool.query("select * from site_pages order by updated_at desc");res.json({pages:rows});}catch(e){next(e);}});
app.post("/api/admin/pages",requireAdmin,async(req,res,next)=>{try{const v=z.object({slug:z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),title:z.string().trim().min(2).max(180),content:z.record(z.unknown()).default({}),status:z.enum(["draft","published","archived"]).default("draft")}).parse(req.body);const {rows}=await pool.query("insert into site_pages(slug,title,content,status,updated_by) values($1,$2,$3,$4,$5) returning *",[v.slug,v.title,JSON.stringify(v.content),v.status,req.user!.id]);await audit(req.user!.id,"page.created","site_page",rows[0].id,{slug:v.slug});res.status(201).json({page:rows[0]});}catch(e){if(e instanceof z.ZodError)return res.status(400).json({error:e.issues[0]?.message});next(e);}});
app.patch("/api/admin/pages/:id",requireAdmin,async(req,res,next)=>{try{const v=z.object({title:z.string().trim().min(2).max(180).optional(),content:z.record(z.unknown()).optional(),status:z.enum(["draft","published","archived"]).optional()}).parse(req.body);const cols:Record<string,string>={title:"title",content:"content",status:"status"};const entries=Object.entries(v);if(!entries.length)return res.status(400).json({error:"No changes supplied."});const vals=entries.map(([k,x])=>k==="content"?JSON.stringify(x):x);const sets=entries.map(([k],i)=>cols[k]+"=$"+(i+1));vals.push(req.params.id,req.user!.id);const {rows}=await pool.query("update site_pages set "+sets.join(",")+",updated_by=$"+(vals.length)+",updated_at=now() where id=$"+(vals.length-1)+" returning *",vals);if(!rows[0])return res.status(404).json({error:"Page not found."});await audit(req.user!.id,"page.updated","site_page",req.params.id,v);res.json({page:rows[0]});}catch(e){if(e instanceof z.ZodError)return res.status(400).json({error:e.issues[0]?.message});next(e);}});
app.get("/api/admin/announcements",requireAdmin,async(_req,res,next)=>{try{const {rows}=await pool.query("select * from announcements order by created_at desc");res.json({announcements:rows});}catch(e){next(e);}});
app.post("/api/admin/announcements",requireAdmin,async(req,res,next)=>{try{const v=z.object({title:z.string().trim().min(2).max(180),body:z.string().trim().min(2).max(10000),status:z.enum(["draft","published","archived"]).default("draft")}).parse(req.body);const {rows}=await pool.query("insert into announcements(title,body,status,created_by) values($1,$2,$3,$4) returning *",[v.title,v.body,v.status,req.user!.id]);await audit(req.user!.id,"announcement.created","announcement",rows[0].id);res.status(201).json({announcement:rows[0]});}catch(e){if(e instanceof z.ZodError)return res.status(400).json({error:e.issues[0]?.message});next(e);}});
app.get("/api/admin/settings",requireAdmin,async(_req,res,next)=>{try{const {rows}=await pool.query("select setting_key,setting_value,updated_at from site_settings order by setting_key");res.json({settings:rows});}catch(e){next(e);}});
app.put("/api/admin/settings/:key",requireAdmin,async(req,res,next)=>{try{const v=z.object({value:z.unknown()}).parse(req.body);const {rows}=await pool.query("insert into site_settings(setting_key,setting_value,updated_by) values($1,$2,$3) on conflict(setting_key) do update set setting_value=excluded.setting_value,updated_by=excluded.updated_by,updated_at=now() returning *",[req.params.key,JSON.stringify(v.value),req.user!.id]);await audit(req.user!.id,"setting.updated","site_setting",req.params.key);res.json({setting:rows[0]});}catch(e){if(e instanceof z.ZodError)return res.status(400).json({error:e.issues[0]?.message});next(e);}});
app.get("/api/admin/audit",requireAdmin,async(_req,res,next)=>{try{const {rows}=await pool.query("select a.*,u.email as actor_email from audit_logs a left join users u on u.id=a.actor_id order by a.created_at desc limit 300");res.json({events:rows});}catch(e){next(e);}});

app.use(express.static(path.resolve(process.cwd(), "../../apps/web/dist"), { index: false, maxAge: "1h" }));
app.get("*", (req, res, next) => { if (req.path.startsWith("/api/")) return next(); res.sendFile(path.resolve(process.cwd(), "../../apps/web/dist/index.html")); });

app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error("API request failed", err);
  res.status(500).json({ error:"An unexpected server error occurred." });
});
app.listen(port, "0.0.0.0", () => console.log(`Veltrix API listening on ${port}`));
process.on("SIGTERM", async () => { await pool.end(); process.exit(0); });
