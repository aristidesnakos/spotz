import { beforeEach, describe, expect, it } from "vitest";
import * as shareItem from "../app/shares/[id]/route";
import * as sharesRoute from "../app/shares/route";
import type { Db } from "../src/lib/db/db";
import { createCaptures, updatePlace } from "../src/lib/db/repo";
import { createShare, defaultTitle, getSharedList, revokeShare } from "../src/lib/db/shares";
import { runPipeline } from "../src/lib/pipeline/pipeline";
import { deps } from "../src/lib/server";
import { extracted, fakeExtract, fakeSearch, place } from "./fixtures";
import { testDb } from "./testdb";

const KURO = place({ id: "g-kuro", name: "Kuro", city: "Athens", neighborhood: "Koukaki", primaryType: "ramen_restaurant" });
const TATTE = place({ id: "g-tatte", name: "Tatte Bakery & Cafe", city: "Boston", country: "United States", neighborhood: "Back Bay", primaryType: "bakery" });

let db: Db;

async function seed() {
  for (const [name, city, p] of [["Kuro", "Athens", KURO], ["Tatte", "Boston", TATTE]] as const) {
    const r = await runPipeline(Buffer.from(""), {
      extract: fakeExtract([extracted({ name, city_hint: city })]),
      search: fakeSearch({ [name.toLowerCase()]: [p] }),
    });
    const [c] = await createCaptures(
      db,
      { screenshot_url: `https://blob.test/screenshots/${name}.png`, screenshot_taken_at: new Date("2026-05-01"), date_source: "photos" },
      r,
    );
    await updatePlace(db, c.place!.id, { notes: `secret note about ${name}` });
  }
}

beforeEach(async () => {
  db = await testDb();
  await seed();
});

describe("share links", () => {
  it("shows the filtered places, live, and never a screenshot", async () => {
    const share = await createShare(db, { filters: { city: "Athens" } });
    expect(share.token).toMatch(/^[A-Za-z0-9_-]{22}$/);
    const list = (await getSharedList(db, share.token))!;
    expect(list.title).toBe("Spotz: Athens");
    expect(list.places.map((p) => p.name)).toEqual(["Kuro"]);

    const text = JSON.stringify(list);
    expect(text).not.toContain("blob.test");
    expect(text).not.toContain("screenshot");
    expect(Object.keys(list.places[0]).sort()).toEqual(
      ["chain_name", "city", "country", "cuisine", "cuisine_secondary", "google_maps_url", "kind", "name", "neighborhood", "notes", "status", "visited_at"],
    );

    // Live: a status change shows up without making a new link.
    const kuroId = (await db.query<{ id: string }>("SELECT id FROM places WHERE google_place_id = 'g-kuro'")).rows[0].id;
    await updatePlace(db, kuroId, { status: "been_there" });
    expect((await getSharedList(db, share.token))!.places[0].status).toBe("been_there");
  });

  it("hides notes and status when the share says so", async () => {
    const share = await createShare(db, { include_notes: false, include_status: false });
    const list = (await getSharedList(db, share.token))!;
    expect(list.places).toHaveLength(2);
    expect(list.places.every((p) => p.notes === null && p.status === null && p.visited_at === null)).toBe(true);
    expect(JSON.stringify(list)).not.toContain("secret note");
  });

  it("includes notes by default", async () => {
    const share = await createShare(db, {});
    expect(JSON.stringify(await getSharedList(db, share.token))).toContain("secret note about Kuro");
  });

  it("stops working once revoked, and unknown tokens find nothing", async () => {
    const share = await createShare(db, {});
    await revokeShare(db, share.id);
    expect(await getSharedList(db, share.token)).toBeNull();
    expect(await getSharedList(db, "AAAAAAAAAAAAAAAAAAAAAA")).toBeNull();
  });

  it("rejects unknown or non-string filters", async () => {
    await expect(createShare(db, { filters: { owner: "x" } })).rejects.toThrow(/unknown filter/);
    await expect(createShare(db, { filters: { city: 3 } })).rejects.toThrow(/must be a string/);
  });

  it("names a share from its filters", () => {
    expect(defaultTitle({})).toBe("Spotz: all places");
    expect(defaultTitle({ city: "Athens", status: "want_to_try", cuisine: "Greek" })).toBe("Spotz: Athens · Want to try · Greek");
  });
});

describe("share endpoints", () => {
  const TOKEN = "test-token-123";
  process.env.SPOTZ_API_TOKEN = TOKEN;
  const auth = { authorization: `Bearer ${TOKEN}`, "content-type": "application/json" };

  it("creates, lists and revokes behind the bearer token", async () => {
    deps.db = async () => db;
    const noAuth = await sharesRoute.POST(new Request("https://spotz.test/shares", { method: "POST", body: "{}" }), undefined as never);
    expect(noAuth.status).toBe(401);

    const created = await sharesRoute.POST(
      new Request("https://spotz.test/shares", { method: "POST", headers: auth, body: JSON.stringify({ filters: { status: "want_to_try" } }) }),
      undefined as never,
    );
    expect(created.status).toBe(201);
    const { share } = await created.json();
    expect(share.url).toBe(`https://spotz.test/s/${share.token}`);

    const bad = await sharesRoute.POST(
      new Request("https://spotz.test/shares", { method: "POST", headers: auth, body: JSON.stringify({ filters: { nope: "x" } }) }),
      undefined as never,
    );
    expect(bad.status).toBe(400);

    const listed = await (await sharesRoute.GET(new Request("https://spotz.test/shares", { headers: auth }), undefined as never)).json();
    expect(listed.shares).toHaveLength(1);

    const del = await shareItem.DELETE(
      new Request(`https://spotz.test/shares/${share.id}`, { method: "DELETE", headers: auth }),
      { params: Promise.resolve({ id: share.id }) },
    );
    expect(del.status).toBe(200);
    const after = await (await sharesRoute.GET(new Request("https://spotz.test/shares", { headers: auth }), undefined as never)).json();
    expect(after.shares).toHaveLength(0);
  });
});
