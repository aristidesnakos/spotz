import { getPlace, type PlacePatch, updatePlace } from "@/lib/db/repo";
import { deps, handler, json } from "@/lib/server";
import { captureView, placeView } from "@/lib/views";

type Ctx = { params: Promise<{ id: string }> };

/** GET /places/:id — detail: screenshots, dates, other branches of the chain. */
export const GET = handler(async (_req: Request, ctx: Ctx) => {
  const { id } = await ctx.params;
  const db = await deps.db();
  const p = await getPlace(db, id);
  return json({
    place: {
      ...placeView(p),
      captures: p.captures.map(captureView),
      branches: p.branches.map(placeView),
    },
  });
});

const EDITABLE = ["status", "visited_at", "notes", "cuisine", "cuisine_secondary", "kind", "chain_name", "neighborhood", "name"];

/** PATCH /places/:id — status, notes, labels. Unknown fields are a 400. */
export const PATCH = handler(async (req: Request, ctx: Ctx) => {
  const { id } = await ctx.params;
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body !== "object") return json({ error: "JSON body required" }, 400);
  const unknown = Object.keys(body).filter((k) => !EDITABLE.includes(k));
  if (unknown.length) return json({ error: `not editable: ${unknown.join(", ")}` }, 400);
  const db = await deps.db();
  return json({ place: placeView(await updatePlace(db, id, body as PlacePatch)) });
});

