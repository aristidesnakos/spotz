import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

/** The tiny database surface the repo needs. Works with pg (Neon) and PGlite (tests). */
export interface Db {
  query<T = Record<string, unknown>>(text: string, params?: unknown[]): Promise<{ rows: T[] }>;
  tx<T>(fn: (db: Db) => Promise<T>): Promise<T>;
}

let shared: Db | null = null;

/** Production database from DATABASE_URL (Neon over TCP via node-postgres). */
export async function getDb(): Promise<Db> {
  if (shared) return shared;
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  const { Pool } = (await import("pg")).default;
  const pool = new Pool({ connectionString: url, max: 3 });
  const db: Db = {
    query: async (text, params) => pool.query(text, params as unknown[]) as never,
    tx: async (fn) => {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const inner: Db = {
          query: async (t, p) => client.query(t, p as unknown[]) as never,
          tx: (f) => f(inner),
        };
        const out = await fn(inner);
        await client.query("COMMIT");
        return out;
      } catch (e) {
        await client.query("ROLLBACK");
        throw e;
      } finally {
        client.release();
      }
    },
  };
  shared = db;
  return db;
}

export function migrationFiles(dir = join(process.cwd(), "migrations")) {
  return readdirSync(dir)
    .filter((f) => f.endsWith(".sql"))
    .sort()
    .map((f) => ({ name: f, sql: readFileSync(join(dir, f), "utf8") }));
}

/** Runs every migration not yet recorded in schema_migrations. */
export async function migrate(db: Db, exec: (sql: string) => Promise<unknown>) {
  await exec(`CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())`);
  const { rows } = await db.query<{ name: string }>("SELECT name FROM schema_migrations");
  const done = new Set(rows.map((r) => r.name));
  const applied: string[] = [];
  for (const m of migrationFiles()) {
    if (done.has(m.name)) continue;
    await exec(m.sql);
    await db.query("INSERT INTO schema_migrations (name) VALUES ($1)", [m.name]);
    applied.push(m.name);
  }
  return applied;
}
