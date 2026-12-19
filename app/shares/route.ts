import { createShare, listShares, type ShareRow } from "@/lib/db/shares";
import { deps, handler, json } from "@/lib/server";

function shareView(s: ShareRow, req: Request) {
  const origin = process.env.SPOTZ_PUBLIC_URL ?? new URL(req.url).origin;
  return { ...s, url: `${origin}/s/${s.token}` };
}

/** GET /shares — active share links. */
export const GET = handler(async (req: Request) => {
  const db = await deps.db();
  return json({ shares: (await listShares(db)).map((s) => shareView(s, req)) });
});

/**
 * POST /shares  { title?, filters?: {status, cuisine, kind, city, neighborhood, chain, q},
 *                include_notes?: true, include_status?: true }
 * Returns a read-only link. Screenshots are never part of a share.
 */
export const POST = handler(async (req: Request) => {
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const bool = (v: unknown) => (typeof v === "boolean" ? v : undefined);
  const db = await deps.db();
  const share = await createShare(db, {
    title: typeof body.title === "string" ? body.title : undefined,
    filters: body.filters,
    include_notes: bool(body.include_notes),
    include_status: bool(body.include_status),
  });
  return json({ share: shareView(share, req) }, 201);
});
