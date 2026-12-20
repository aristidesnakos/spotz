import { confirmCapture } from "@/lib/db/repo";
import { deps, handler, json } from "@/lib/server";
import { captureView } from "@/lib/views";

type Ctx = { params: Promise<{ id: string }> };

/** POST /captures/:id/confirm  { "google_place_id": "..." } — one of the capture's candidates. */
export const POST = handler(async (req: Request, ctx: Ctx) => {
  const { id } = await ctx.params;
  const body = (await req.json().catch(() => ({}))) as { google_place_id?: string };
  if (!body.google_place_id) return json({ error: "google_place_id is required" }, 400);
  const db = await deps.db();
  return json({ capture: captureView(await confirmCapture(db, id, body.google_place_id)) });
});
