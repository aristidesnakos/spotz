import { beforeEach, describe, expect, it } from "vitest";
import { config } from "../src/lib/config";
import type { Db } from "../src/lib/db/db";
import {
  BadRequest,
  confirmCapture,
  createCaptures,
  getPlace,
  listPlaces,
  rejectCapture,
  updatePlace,
} from "../src/lib/db/repo";
import type { ExtractedPlace } from "../src/lib/pipeline/extract";
import type { PlaceResult } from "../src/lib/pipeline/places";
import { runPipeline } from "../src/lib/pipeline/pipeline";
import { extracted, fakeExtract, fakeSearch, place } from "./fixtures";
import { testDb } from "./testdb";

const KURO = place({ id: "g-kuro", name: "Kuro", city: "Athens", neighborhood: "Koukaki", primaryType: "ramen_restaurant" });
const TATTE_BB = place({ id: "g-tatte-bb", name: "Tatte Bakery & Cafe", city: "Boston", country: "United States", neighborhood: "Back Bay", primaryType: "bakery" });
const TATTE_BH = place({ id: "g-tatte-bh", name: "Tatte Bakery & Cafe", city: "Boston", country: "United States", neighborhood: "Beacon Hill", primaryType: "bakery" });

async function capture(db: Db, takenAt: string, places: ExtractedPlace[], search: Record<string, PlaceResult[]>) {
  const result = await runPipeline(Buffer.from(""), { extract: fakeExtract(places), search: fakeSearch(search) });
  return createCaptures(
    db,
    { screenshot_url: `blob://${takenAt}.png`, screenshot_taken_at: new Date(takenAt), date_source: "photos" },
    result,
  );
}

const kuro = (city: string | null = "Athens") => [extracted({ name: "Kuro", city_hint: city })];

let db: Db;
beforeEach(async () => {
  db = await testDb();
});

describe("confidence threshold", () => {
  it("auto-saves at or above the threshold", async () => {
    const [c] = await capture(db, "2026-05-01T10:00:00Z", kuro(), { kuro: [KURO] });
    expect(c.match_confidence).toBeGreaterThanOrEqual(config.autoSaveThreshold);
    expect(c.state).toBe("saved");
    expect(c.place?.name).toBe("Kuro");
    expect(c.place?.status).toBe("want_to_try");
    expect(c.place?.cuisine).toBe("Ramen");
    expect(c.place?.neighborhood).toBe("Koukaki");
    expect(new Date(c.place!.first_seen_at).toISOString()).toBe("2026-05-01T10:00:00.000Z");
  });

  it("keeps a below-threshold match pending with its candidates, and saves nothing", async () => {
    const [c] = await capture(db, "2026-05-01T10:00:00Z", kuro(null), {
      kuro: [KURO, place({ id: "g-kuro2", name: "Kuro Sushi", city: "Thessaloniki" })],
    });
    expect(c.match_confidence!).toBeLessThan(config.autoSaveThreshold);
    expect(c.state).toBe("pending");
    expect(c.candidates.length).toBe(2);
    expect(await listPlaces(db)).toHaveLength(0);

    const confirmed = await confirmCapture(db, c.id, "g-kuro");
    expect(confirmed.state).toBe("saved");
    expect(confirmed.place?.google_place_id).toBe("g-kuro");
  });

  it("refuses to confirm a place that wasn't a candidate", async () => {
    const [c] = await capture(db, "2026-05-01T10:00:00Z", kuro(null), {
      kuro: [KURO, place({ id: "g-kuro2", name: "Kuro Sushi", city: "Thessaloniki" })],
    });
    await expect(confirmCapture(db, c.id, "g-made-up")).rejects.toBeInstanceOf(BadRequest);
  });

  it("rejects non-food screenshots without saving a place", async () => {
    const [c] = await capture(db, "2026-05-01T10:00:00Z", [extracted({ name: "Acropolis Museum", is_food_place: false })], {});
    expect(c.state).toBe("rejected");
    expect(c.reject_reason).toBe("not_food");
    expect(await listPlaces(db)).toHaveLength(0);
  });
});

describe("merge rule", () => {
  it("merges the same Google place ID and keeps the earliest screenshot date", async () => {
    await capture(db, "2026-05-10T10:00:00Z", kuro(), { kuro: [KURO] });
    await capture(db, "2026-03-02T09:00:00Z", kuro(), { kuro: [KURO] }); // earlier
    await capture(db, "2026-08-20T09:00:00Z", kuro(), { kuro: [KURO] }); // later

    const places = await listPlaces(db);
    expect(places).toHaveLength(1);
    expect(places[0].screenshot_count).toBe(3);
    expect(new Date(places[0].first_seen_at).toISOString()).toBe("2026-03-02T09:00:00.000Z");

    const detail = await getPlace(db, places[0].id);
    expect(detail.captures.map((c) => new Date(c.screenshot_taken_at).toISOString())).toEqual([
      "2026-03-02T09:00:00.000Z",
      "2026-05-10T10:00:00.000Z",
      "2026-08-20T09:00:00.000Z",
    ]);
  });

  it("doesn't overwrite Ari's edits when a new screenshot merges in", async () => {
    const [c] = await capture(db, "2026-05-10T10:00:00Z", kuro(), { kuro: [KURO] });
    await updatePlace(db, c.place!.id, { status: "been_there", notes: "go at lunch", cuisine: "Japanese" });
    await capture(db, "2026-05-11T10:00:00Z", kuro(), { kuro: [KURO] });
    const p = await getPlace(db, c.place!.id);
    expect(p.status).toBe("been_there");
    expect(p.notes).toBe("go at lunch");
    expect(p.cuisine).toBe("Japanese");
  });
});

describe("chains", () => {
  it("keeps branches as separate listings sharing a chain_name, never merged", async () => {
    const [a] = await capture(db, "2026-05-01T10:00:00Z", [extracted({ name: "Tatte", city_hint: "Boston" })], {
      tatte: [TATTE_BB, TATTE_BH],
    });
    // Two same-named branches → unsure → Ari picks.
    expect(a.state).toBe("pending");
    await confirmCapture(db, a.id, "g-tatte-bb");

    const [b] = await capture(db, "2026-05-02T10:00:00Z", [extracted({ name: "Tatte", city_hint: "Boston" })], {
      tatte: [TATTE_BH, TATTE_BB],
    });
    await confirmCapture(db, b.id, "g-tatte-bh");

    const places = await listPlaces(db);
    expect(places).toHaveLength(2);
    expect(new Set(places.map((p) => p.google_place_id))).toEqual(new Set(["g-tatte-bb", "g-tatte-bh"]));
    expect(places.every((p) => p.chain_name === "Tatte Bakery & Cafe")).toBe(true);

    const detail = await getPlace(db, places[0].id);
    expect(detail.branches.map((p) => p.id)).toEqual([places[1].id]);
    expect(await listPlaces(db, { chain: "Tatte Bakery & Cafe" })).toHaveLength(2);
  });

  it("uses the vision step's chain hint when there is one", async () => {
    const [c] = await capture(db, "2026-05-01T10:00:00Z", [extracted({ name: "Kuro", city_hint: "Athens", chain_hint: "Kuro Group" })], {
      kuro: [KURO],
    });
    expect(c.place?.chain_name).toBe("Kuro Group");
  });
});

describe("undo and reject", () => {
  it("Undo on an auto-saved capture that created the place removes the place", async () => {
    const [c] = await capture(db, "2026-05-01T10:00:00Z", kuro(), { kuro: [KURO] });
    const undone = await rejectCapture(db, c.id, "undo");
    expect(undone.state).toBe("rejected");
    expect(undone.place_id).toBeNull();
    expect(await listPlaces(db)).toHaveLength(0);
  });

  it("Undo on a capture that merged keeps the place and recomputes first_seen_at", async () => {
    await capture(db, "2026-05-10T10:00:00Z", kuro(), { kuro: [KURO] });
    const [early] = await capture(db, "2026-03-02T09:00:00Z", kuro(), { kuro: [KURO] });
    await rejectCapture(db, early.id, "undo");
    const [p] = await listPlaces(db);
    expect(p.screenshot_count).toBe(1);
    expect(new Date(p.first_seen_at).toISOString()).toBe("2026-05-10T10:00:00.000Z");
  });

  it("Undo of the first capture keeps the place when a later one still points at it", async () => {
    const [first] = await capture(db, "2026-03-02T09:00:00Z", kuro(), { kuro: [KURO] });
    await capture(db, "2026-05-10T10:00:00Z", kuro(), { kuro: [KURO] });
    await rejectCapture(db, first.id, "undo");
    const places = await listPlaces(db);
    expect(places).toHaveLength(1);
    expect(new Date(places[0].first_seen_at).toISOString()).toBe("2026-05-10T10:00:00.000Z");
  });
});

describe("multi-place screenshots", () => {
  it("creates one capture per place, sharing the screenshot", async () => {
    const caps = await capture(
      db,
      "2026-05-01T10:00:00Z",
      [extracted({ name: "Kuro", city_hint: "Athens" }), extracted({ name: "Tatte", city_hint: "Boston" })],
      { kuro: [KURO], tatte: [TATTE_BB] },
    );
    expect(caps).toHaveLength(2);
    expect(new Set(caps.map((c) => c.upload_id)).size).toBe(1);
    expect(caps.map((c) => c.place_index)).toEqual([0, 1]);
    expect(caps.every((c) => c.screenshot_url === caps[0].screenshot_url)).toBe(true);
  });
});

describe("status and filters", () => {
  it("records visited_at on Been there and clears it on Want to try", async () => {
    const [c] = await capture(db, "2026-05-01T10:00:00Z", kuro(), { kuro: [KURO] });
    const now = new Date("2026-06-01T20:00:00Z");
    const been = await updatePlace(db, c.place!.id, { status: "been_there" }, now);
    expect(new Date(been.visited_at!).toISOString()).toBe(now.toISOString());
    const back = await updatePlace(db, c.place!.id, { status: "want_to_try" });
    expect(back.visited_at).toBeNull();
  });

  it("rejects a cuisine outside the fixed list", async () => {
    const [c] = await capture(db, "2026-05-01T10:00:00Z", kuro(), { kuro: [KURO] });
    await expect(updatePlace(db, c.place!.id, { cuisine: "Space food" })).rejects.toBeInstanceOf(BadRequest);
  });

  it("filters by status, cuisine (incl. second tag), kind, city and name search", async () => {
    await capture(db, "2026-05-01T10:00:00Z", [extracted({ name: "Kuro", city_hint: "Athens", cuisine_clues: ["Japanese"] })], { kuro: [KURO] });
    const [t] = await capture(db, "2026-05-02T10:00:00Z", [extracted({ name: "Tatte", city_hint: "Boston" })], { tatte: [TATTE_BB] });
    await updatePlace(db, t.place!.id, { status: "been_there" });

    expect((await listPlaces(db, { status: "been_there" })).map((p) => p.name)).toEqual(["Tatte Bakery & Cafe"]);
    expect((await listPlaces(db, { cuisine: "Japanese" })).map((p) => p.name)).toEqual(["Kuro"]);
    expect((await listPlaces(db, { kind: "bakery" })).map((p) => p.name)).toEqual(["Tatte Bakery & Cafe"]);
    expect((await listPlaces(db, { city: "Athens" })).map((p) => p.name)).toEqual(["Kuro"]);
    expect((await listPlaces(db, { q: "tat" })).map((p) => p.name)).toEqual(["Tatte Bakery & Cafe"]);
    expect((await listPlaces(db, { q: "100%" }))).toEqual([]);
  });
});
