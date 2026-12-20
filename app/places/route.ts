import { listPlaces } from "@/lib/db/repo";
import { deps, handler, json } from "@/lib/server";
import { placeView } from "@/lib/views";

/** GET /places?status=&cuisine=&kind=&city=&neighborhood=&chain=&q= */
export const GET = handler(async (req: Request) => {
  const sp = new URL(req.url).searchParams;
  const pick = (k: string) => sp.get(k) || undefined;
  const db = await deps.db();
  const places = await listPlaces(db, {
    status: pick("status"),
    cuisine: pick("cuisine"),
    kind: pick("kind"),
    city: pick("city"),
    neighborhood: pick("neighborhood"),
    chain: pick("chain"),
    q: pick("q"),
  });
  return json({ places: places.map(placeView) });
});
