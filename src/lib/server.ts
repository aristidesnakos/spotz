import { timingSafeEqual } from "node:crypto";
import { type Db, getDb } from "./db/db";
import { BadRequest, NotFound } from "./db/repo";
import { extractWithClaude } from "./pipeline/extract";
import type { PipelineDeps } from "./pipeline/pipeline";
import { searchGooglePlaces } from "./pipeline/places";

export interface ScreenshotStore {
  put(pathname: string, body: Buffer, contentType: string): Promise<string>;
  get(pathname: string): Promise<{ body: ReadableStream | Buffer; contentType: string } | null>;
}

const vercelBlob: ScreenshotStore = {
  async put(pathname, body, contentType) {
    const { put } = await import("@vercel/blob");
    const r = await put(pathname, body, { access: "private", contentType, addRandomSuffix: false });
    return r.url;
  },
  async get(pathname) {
    const { get } = await import("@vercel/blob");
    const r = await get(pathname, { access: "private" });
    if (!r || r.statusCode !== 200) return null;
    return { body: r.stream, contentType: r.blob.contentType };
  },
};

/** Dependencies, swappable in tests. */
export const deps: {
  db: () => Promise<Db>;
  pipeline: PipelineDeps;
  store: ScreenshotStore;
} = {
  db: getDb,
  pipeline: { extract: extractWithClaude, search: searchGooglePlaces },
  store: vercelBlob,
};

/** One shared bearer token for a one-user v1, compared in constant time. */
export function authorized(req: Request): boolean {
  const want = process.env.SPOTZ_API_TOKEN;
  if (!want) return false;
  const got = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  const a = Buffer.from(got);
  const b = Buffer.from(want);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function json(data: unknown, status = 200) {
  return Response.json(data, { status });
}

/** Wraps a handler with auth and error mapping. */
export function handler<C>(fn: (req: Request, ctx: C) => Promise<Response>) {
  return async (req: Request, ctx: C) => {
    if (!authorized(req)) return json({ error: "unauthorized" }, 401);
    try {
      return await fn(req, ctx);
    } catch (e) {
      if (e instanceof NotFound) return json({ error: e.message }, 404);
      if (e instanceof BadRequest) return json({ error: e.message }, 400);
      console.error(e);
      return json({ error: "internal error" }, 500);
    }
  };
}

/** Blob URL → the app's authenticated path for it. */
export function screenshotPath(url: string) {
  try {
    return `/screenshots/${new URL(url).pathname.replace(/^\/+/, "")}`;
  } catch {
    return url;
  }
}
