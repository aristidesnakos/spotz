import { beforeEach, describe, expect, it } from "vitest";
import * as captures from "../app/captures/route";
import * as confirm from "../app/captures/[id]/confirm/route";
import * as reject from "../app/captures/[id]/reject/route";
import * as places from "../app/places/route";
import * as place from "../app/places/[id]/route";
import * as screenshots from "../app/screenshots/[...path]/route";
import { deps } from "../src/lib/server";
import type { ExtractedPlace } from "../src/lib/pipeline/extract";
import { extracted, fakeExtract, fakeSearch, place as gplace } from "./fixtures";
import { testDb } from "./testdb";

const TOKEN = "test-token-123";
process.env.SPOTZ_API_TOKEN = TOKEN;
const BASE = "https://spotz.test";
const auth = { authorization: `Bearer ${TOKEN}` };

const KURO = gplace({ id: "g-kuro", name: "Kuro", city: "Athens", neighborhood: "Koukaki", primaryType: "ramen_restaurant" });
const NIKOS = [
  gplace({ id: "g-nikos-1", name: "Taverna Nikos", city: "Athens", neighborhood: "Plaka" }),
  gplace({ id: "g-nikos-2", name: "Taverna Nikos", city: "Athens", neighborhood: "Pangrati" }),
];

const blobs = new Map<string, Buffer>();
let nextExtraction: ExtractedPlace[] = [];

beforeEach(async () => {
  const db = await testDb();
  deps.db = async () => db;
  deps.pipeline = {
    extract: (img) => fakeExtract(nextExtraction)(img),
    search: fakeSearch({ kuro: [KURO], nikos: NIKOS }),
  };
  blobs.clear();
  deps.store = {
    put: async (p, body) => {
      blobs.set(p, body);
      return `https://blob.test/${p}`;
    },
    get: async (p) => (blobs.has(p) ? { body: blobs.get(p)!, contentType: "image/png" } : null),
  };
});

function upload(fields: Record<string, string> = {}, headers: Record<string, string> = auth) {
  const fd = new FormData();
  fd.set("image", new File([new Uint8Array([137, 80, 78, 71])], "shot.png", { type: "image/png" }));
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return captures.POST(new Request(`${BASE}/captures`, { method: "POST", body: fd, headers }), undefined as never);
}

const ctx = <T>(params: T) => ({ params: Promise.resolve(params) });
const post = (path: string, body: unknown) =>
  new Request(`${BASE}${path}`, { method: "POST", headers: { ...auth, "content-type": "application/json" }, body: JSON.stringify(body) });

describe("API", () => {
  it("refuses requests without the bearer token", async () => {
    const res = await places.GET(new Request(`${BASE}/places`), undefined as never);
    expect(res.status).toBe(401);
    const bad = await places.GET(new Request(`${BASE}/places`, { headers: { authorization: "Bearer nope" } }), undefined as never);
    expect(bad.status).toBe(401);
  });

  it("POST /captures stores the screenshot, auto-saves a confident match, and keeps the date", async () => {
    nextExtraction = [extracted({ name: "Kuro", city_hint: "Athens" })];
    const res = await upload({ screenshot_taken_at: "2026-04-03T18:22:00Z", date_source: "photos" });
    expect(res.status).toBe(201);
    const body = await res.json();
    const [c] = body.captures;
    expect(c.state).toBe("saved");
    expect(c.date_source).toBe("photos");
    expect(c.screenshot_taken_at).toBe("2026-04-03T18:22:00.000Z");
    expect(c.screenshot_url).toBe(`/screenshots/screenshots/${body.upload_id}.png`);
    expect(c.place.name).toBe("Kuro");

    // The screenshot is served back through the authenticated route.
    const img = await screenshots.GET(
      new Request(`${BASE}${c.screenshot_url}`, { headers: auth }),
      ctx({ path: ["screenshots", `${body.upload_id}.png`] }),
    );
    expect(img.status).toBe(200);
    expect(new Uint8Array(await img.arrayBuffer())).toEqual(new Uint8Array([137, 80, 78, 71]));
  });

  it("marks the date source as upload when no date is sent", async () => {
    nextExtraction = [extracted({ name: "Kuro", city_hint: "Athens" })];
    const [c] = (await (await upload({ date_source: "photos" })).json()).captures;
    expect(c.date_source).toBe("upload");
  });

  it("unsure match → pending with ≤3 candidates → confirm one", async () => {
    nextExtraction = [extracted({ name: "Taverna Nikos", city_hint: "Athens" })];
    const [c] = (await (await upload({ screenshot_taken_at: "2026-04-03T18:22:00Z", date_source: "photos" })).json()).captures;
    expect(c.state).toBe("pending");
    expect(c.candidates.length).toBeLessThanOrEqual(3);

    const res = await confirm.POST(post(`/captures/${c.id}/confirm`, { google_place_id: "g-nikos-2" }), ctx({ id: c.id }));
    expect(res.status).toBe(200);
    expect((await res.json()).capture.place.neighborhood).toBe("Pangrati");

    const bad = await confirm.POST(post(`/captures/${c.id}/confirm`, { google_place_id: "g-other" }), ctx({ id: c.id }));
    expect(bad.status).toBe(400);
  });

  it("Not a place and Undo", async () => {
    nextExtraction = [extracted({ name: "Kuro", city_hint: "Athens" })];
    const [c] = (await (await upload({ screenshot_taken_at: "2026-04-03T18:22:00Z", date_source: "photos" })).json()).captures;
    const res = await reject.POST(post(`/captures/${c.id}/reject`, { reason: "undo" }), ctx({ id: c.id }));
    expect((await res.json()).capture.state).toBe("rejected");
    const list = await (await places.GET(new Request(`${BASE}/places`, { headers: auth }), undefined as never)).json();
    expect(list.places).toHaveLength(0);

    const missing = await reject.POST(post(`/captures/00000000-0000-0000-0000-000000000000/reject`, {}), ctx({ id: "00000000-0000-0000-0000-000000000000" }));
    expect(missing.status).toBe(404);
  });

  it("GET /places filters, PATCH flips status and validates fields", async () => {
    nextExtraction = [extracted({ name: "Kuro", city_hint: "Athens" })];
    const [c] = (await (await upload({ screenshot_taken_at: "2026-04-03T18:22:00Z", date_source: "photos" })).json()).captures;
    const id = c.place.id;

    const patch = (body: unknown) =>
      place.PATCH(
        new Request(`${BASE}/places/${id}`, { method: "PATCH", headers: { ...auth, "content-type": "application/json" }, body: JSON.stringify(body) }),
        ctx({ id }),
      );
    const flipped = await (await patch({ status: "been_there", notes: "try the tantanmen" })).json();
    expect(flipped.place.status).toBe("been_there");
    expect(flipped.place.visited_at).not.toBeNull();
    expect(flipped.place.google_maps_url).toContain("query_place_id=g-kuro");

    expect((await patch({ google_place_id: "x" })).status).toBe(400);
    expect((await patch({ cuisine: "Moon" })).status).toBe(400);

    const get = (qs: string) => places.GET(new Request(`${BASE}/places?${qs}`, { headers: auth }), undefined as never).then((r) => r.json());
    expect((await get("status=been_there")).places).toHaveLength(1);
    expect((await get("status=want_to_try")).places).toHaveLength(0);
    expect((await get("cuisine=Ramen&city=Athens")).places).toHaveLength(1);

    const detail = await (await place.GET(new Request(`${BASE}/places/${id}`, { headers: auth }), ctx({ id }))).json();
    expect(detail.place.captures).toHaveLength(1);
    expect(detail.place.branches).toEqual([]);
  });

  it("rejects bad uploads", async () => {
    const fd = new FormData();
    const noImage = await captures.POST(new Request(`${BASE}/captures`, { method: "POST", body: fd, headers: auth }), undefined as never);
    expect(noImage.status).toBe(400);
    expect((await upload({ screenshot_taken_at: "yesterday" })).status).toBe(400);
    expect((await upload({ screenshot_taken_at: "2026-04-03T18:22:00Z", date_source: "guess" })).status).toBe(400);
  });
});
