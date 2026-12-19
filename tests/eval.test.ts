import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { runEval } from "../scripts/eval";
import { parseCsv } from "../src/lib/eval/csv";
import { gate, renderTable } from "../src/lib/eval/evaluate";
import type { ExtractFn } from "../src/lib/pipeline/extract";
import { extracted, fakeSearch, place } from "./fixtures";

describe("csv", () => {
  it("parses quotes, commas, comments and CRLF", () => {
    const rows = parseCsv('a,b\r\n# comment,x\r\n"x, y","say ""hi"""\r\n');
    expect(rows).toEqual([{ a: "x, y", b: 'say "hi"' }]);
  });
});

describe("eval run (fake model and Places)", () => {
  it("scores places, failures, neighborhoods, cuisine and cost", async () => {
    const dir = mkdtempSync(join(tmpdir(), "spotz-eval-"));
    mkdirSync(join(dir, "screenshots"));
    for (const f of ["gm1.png", "gm2.png", "tt1.png", "ig1.png"]) writeFileSync(join(dir, "screenshots", f), "x");
    writeFileSync(
      join(dir, "labels.csv"),
      [
        "file,source_app,city,is_food_place,expected_name,expected_google_place_id,expected_neighborhood,expected_cuisine,notes",
        "gm1.png,google_maps,Athens,yes,Kuro,,Koukaki,Ramen,",
        "gm2.png,google_maps,Boston,yes,Neptune Oyster,,North End,Seafood,",
        "tt1.png,tiktok,Athens,yes,Nikos,,,Greek,",
        "ig1.png,instagram,Athens,no,,,,,museum",
        "missing.png,tiktok,Athens,yes,Ghost,,,,",
      ].join("\n"),
    );

    // Every file's bytes are "x", so the fake model answers in call order.
    const queue: ReturnType<typeof extracted>[][] = [];
    const extract: ExtractFn = async () => ({
      extraction: { places: queue.shift() ?? [] },
      model: "claude-sonnet-5-5",
      usage: { input_tokens: 2000, output_tokens: 200 },
    });
    // concurrency 1 keeps files in label order: gm1, gm2, tt1, ig1
    queue.push(
      [extracted({ name: "Kuro", city_hint: "Athens", cuisine_clues: ["ramen"] })],
      [extracted({ name: "Neptune Oyster", city_hint: "Boston" })],
      [extracted({ name: "Nikos", city_hint: null, source_app: "tiktok" })],
      [extracted({ name: "Acropolis Museum", is_food_place: false, source_app: "instagram" })],
    );
    const search = fakeSearch({
      kuro: [place({ id: "k", name: "Kuro", city: "Athens", neighborhood: "Koukaki", primaryType: "ramen_restaurant" })],
      neptune: [
        place({ id: "n", name: "Neptune Oyster", city: "Boston", country: "United States", countryCode: "US", neighborhood: "North End", primaryType: "seafood_restaurant", address: "63 Salem St, Boston, MA 02113, USA" }),
      ],
      nikos: [place({ id: "wrong", name: "Nikos", city: "Chicago", country: "United States" })],
    });

    const s = await runEval({ dir, concurrency: 1 }, { extract, search });
    const byName = Object.fromEntries(s.rows.map((r) => [r.label.file, r]));

    expect(byName["gm1.png"].place_correct).toBe(true);
    expect(byName["gm1.png"].auto_saved).toBe(true);
    expect(byName["gm1.png"].neighborhood_correct).toBe(true);
    expect(byName["gm1.png"].cuisine_agrees).toBe(true);
    expect(byName["gm2.png"].place_correct).toBe(true);
    expect(byName["tt1.png"].place_correct).toBe(false);
    expect(byName["tt1.png"].failure).toMatch(/no city hint/);
    expect(byName["ig1.png"].place_correct).toBe(true); // correctly rejected
    expect(byName["missing.png"].failure).toMatch(/not found/);

    const table = renderTable(s);
    expect(table).toContain("| Correct place, Google Maps | 95% | ≥ 85% | 100% (2/2) |");
    expect(table).toContain("| Correct place, TikTok + Instagram | 70% | ≥ 55% | 0% (0/2) |");
    expect(table).toContain("Non-food screenshots rejected | — | — | 100% (1/1)");
    // vision 2000*2+200*10 = $0.006; places: 3 calls / 4 screenshots × $0.032 = $0.024
    expect(table).toContain("$0.0300 (vision $0.0060 + Places $0.0240)");

    const g = gate(s);
    expect(g.pass).toBe(false);
    expect(g.reasons[0]).toMatch(/TikTok\/Instagram correct place 0%/);
  });
});
