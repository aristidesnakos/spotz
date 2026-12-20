import { deps, handler, json } from "@/lib/server";

type Ctx = { params: Promise<{ path: string[] }> };

/** GET /screenshots/<pathname> — private Blob, behind the same bearer token. */
export const GET = handler(async (_req: Request, ctx: Ctx) => {
  const { path } = await ctx.params;
  const pathname = path.join("/");
  if (!pathname.startsWith("screenshots/") || pathname.includes("..")) return json({ error: "not found" }, 404);
  const file = await deps.store.get(pathname);
  if (!file) return json({ error: "not found" }, 404);
  return new Response(file.body as BodyInit, {
    headers: { "Content-Type": file.contentType, "Cache-Control": "private, max-age=86400" },
  });
});
