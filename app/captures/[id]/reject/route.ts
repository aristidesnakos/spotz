import { rejectCapture } from "@/lib/db/repo";
import { deps, handler, json } from "@/lib/server";
import { captureView } from "@/lib/views";

type Ctx = { params: Promise<{ id: string }> };

/**
 * POST /captures/:id/reject  { "reason"?: "not_a_place" | "undo" }
 * On a pending capture: "Not a place". On a saved one: Undo.
 */
export const POST = handler(async (req: Request, ctx: Ctx) => {
  const { id } = await ctx.params;
  const body = (await req.json().catch(() => ({}))) as { reason?: string };
  const db = await deps.db();
  return json({ capture: captureView(await rejectCapture(db, id, body.reason ?? "not_a_place")) });
});
