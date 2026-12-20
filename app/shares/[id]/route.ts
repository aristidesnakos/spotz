import { revokeShare } from "@/lib/db/shares";
import { deps, handler, json } from "@/lib/server";

type Ctx = { params: Promise<{ id: string }> };

/** DELETE /shares/:id — turns the link off. The page then returns 404. */
export const DELETE = handler(async (_req: Request, ctx: Ctx) => {
  const { id } = await ctx.params;
  const db = await deps.db();
  const s = await revokeShare(db, id);
  return json({ share: { id: s.id, revoked_at: s.revoked_at } });
});
