/**
 * Applies migrations/*.sql to DATABASE_URL.
 *   vercel env pull .env.local && npm run migrate
 */
import { existsSync, readFileSync } from "node:fs";
import pg from "pg";
import { type Db, migrate } from "../src/lib/db/db";

for (const f of [".env.local", ".env"]) {
  if (!existsSync(f)) continue;
  for (const line of readFileSync(f, "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}
const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set (vercel env pull .env.local)");

const client = new pg.Client({ connectionString: url });
await client.connect();
const db: Db = {
  query: async (t, p) => client.query(t, p as unknown[]) as never,
  tx: (fn) => fn(db),
};
const applied = await migrate(db, (sql) => client.query(sql));
console.log(applied.length ? `Applied: ${applied.join(", ")}` : "Already up to date");
await client.end();
