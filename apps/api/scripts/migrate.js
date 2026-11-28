import "dotenv/config";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import pg from "pg";
const { Pool } = pg;
if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required");
const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: process.env.NODE_ENV === "production" ? { rejectUnauthorized: false } : undefined, max: 1 });
try {
  await pool.query("create table if not exists schema_migrations (filename text primary key, applied_at timestamptz not null default now())");
  const dir = path.resolve(process.cwd(), "../../db/migrations");
  const files = (await readdir(dir)).filter(f => f.endsWith(".sql")).sort();
  for (const filename of files) {
    const exists = await pool.query("select 1 from schema_migrations where filename=$1", [filename]);
    if (exists.rowCount) continue;
    const sql = await readFile(path.join(dir, filename), "utf8");
    const client = await pool.connect();
    try {
      await client.query("begin");
      await client.query(sql);
      await client.query("insert into schema_migrations(filename) values($1)", [filename]);
      await client.query("commit");
      console.log("Applied migration:", filename);
    } catch (error) { await client.query("rollback"); throw error; }
    finally { client.release(); }
  }
} finally { await pool.end(); }
