import { PGlite } from "@electric-sql/pglite";
import { type Db, migrate } from "../src/lib/db/db";

/** A fresh in-memory Postgres (PGlite) with the real migrations applied. */
export async function testDb(): Promise<Db> {
  const pg = new PGlite();
  const wrap = (q: { query: PGlite["query"] }): Db => ({
    query: async (text, params) => {
      const r = await q.query(text, params as unknown[]);
      return { rows: r.rows as never[] };
    },
    tx: async (fn) => {
      // PGlite serialises queries; nested tx calls reuse the outer transaction.
      return pg.transaction(async (t) => {
        const inner: Db = {
          query: async (text, params) => ({ rows: (await t.query(text, params as unknown[])).rows as never[] }),
          tx: (f) => f(inner),
        };
        return fn(inner);
      });
    },
  });
  const db = wrap(pg);
  await migrate(db, (sql) => pg.exec(sql));
  return db;
}
