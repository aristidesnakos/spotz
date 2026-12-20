import { describe, expect, it } from "vitest";
import { config } from "../src/lib/config";
import { toCuisine, kindFromTypes } from "../src/lib/cuisines";
import { labelPlace, neighborhoodOf } from "../src/lib/pipeline/label";
import { decide, matchPlace, runPipeline } from "../src/lib/pipeline/pipeline";
import { buildQuery } from "../src/lib/pipeline/places";
import { cityMatch, nameSimilarity, normalizeName, scoreCandidates } from "../src/lib/pipeline/score";
import { extracted, fakeExtract, fakeSearch, place } from "./fixtures";

describe("name similarity", () => {
  it("transliterates Greek and strips accents", () => {
    expect(normalizeName("Ταβέρνα Ψαρρά")).toBe("taverna psarra");
    expect(nameSimilarity("Ταβέρνα Ψαρρά", "Taverna Psarra")).toBe(1);
  });
  it("treats containment as strong evidence", () => {
    expect(nameSimilarity("Kuro", "Kuro Ramen Bar")).toBeGreaterThanOrEqual(0.85);
  });
  it("scores unrelated names low", () => {
    expect(nameSimilarity("Kuro", "Tatte Bakery")).toBeLessThan(0.3);
  });
});

describe("city match", () => {
  const athens = place({ id: "a", name: "X", city: "Athens" });
  it("matches, misses, and is neutral without a hint", () => {
    expect(cityMatch("Athens, Greece", athens)).toBe(1);
    expect(cityMatch("Boston", athens)).toBe(0);
    expect(cityMatch(null, athens)).toBe(0.5);
  });
  it("gives partial credit inside the metro area", () => {
    const cambridge = place({ id: "c", name: "X", city: "Cambridge", country: "United States", address: "1 Main St, Cambridge, MA 02139, USA" });
    expect(cityMatch("Boston", cambridge)).toBe(0.75);
  });
});

describe("labels", () => {
  it("takes neighborhood, then sublocality_level_1, else flags it missing", () => {
    expect(neighborhoodOf(place({ id: "1", name: "a", neighborhood: "Koukaki", sublocality: "X" }))).toBe("Koukaki");
    expect(neighborhoodOf(place({ id: "2", name: "a", sublocality: "Back Bay" }))).toBe("Back Bay");
    const l = labelPlace(place({ id: "3", name: "a", city: "Athens" }), []);
    expect(l.neighborhood).toBeNull();
    expect(l.neighborhood_missing).toBe(true);
  });
  it("maps a specific primaryType to cuisine", () => {
    const l = labelPlace(place({ id: "r", name: "Kuro", primaryType: "ramen_restaurant" }), ["Greek"]);
    expect(l.cuisine).toBe("Ramen");
    expect(l.cuisine_from).toBe("places_type");
    expect(l.cuisine_secondary).toBe("Greek");
  });
  it("uses vision clues, limited to the fixed list, when the type is generic", () => {
    const l = labelPlace(place({ id: "g", name: "Nikos" }), ["souvlaki", "spaceship"]);
    expect(l.cuisine).toBe("Taverna/Grill");
    expect(l.cuisine_from).toBe("vision_clues");
  });
  it("falls back to a kind default, then Other", () => {
    expect(labelPlace(place({ id: "c", name: "a", primaryType: "coffee_roastery", types: ["cafe"] }), []).cuisine).toBe("Cafe");
    expect(labelPlace(place({ id: "x", name: "a" }), []).cuisine).toBe("Other");
  });
  it("derives kind", () => {
    expect(kindFromTypes("wine_bar", ["bar"])).toBe("bar");
    expect(kindFromTypes("bakery", [])).toBe("bakery");
    expect(kindFromTypes("coffee_shop", ["cafe"])).toBe("cafe");
    expect(kindFromTypes("greek_restaurant", [])).toBe("restaurant");
  });
  it("matches free-text cuisine to the list, longest part first", () => {
    expect(toCuisine("wine bar")).toBe("Wine bar");
    expect(toCuisine("Ramen")).toBe("Ramen");
    expect(toCuisine("gelato")).toBe("Dessert/Ice cream");
    expect(toCuisine("zzz")).toBeNull();
  });
});

describe("confidence and the threshold", () => {
  it("is high for one exact match in the right city", () => {
    const [top] = scoreCandidates({ name: "Kuro", city_hint: "Athens" }, [
      place({ id: "k", name: "Kuro", city: "Athens", primaryType: "ramen_restaurant" }),
    ]);
    expect(top.confidence).toBeGreaterThanOrEqual(config.autoSaveThreshold);
  });

  it("stays below the threshold for two same-named branches (chain)", () => {
    const scored = scoreCandidates({ name: "Tatte Bakery", city_hint: "Boston" }, [
      place({ id: "t1", name: "Tatte Bakery & Cafe", city: "Boston", primaryType: "bakery" }),
      place({ id: "t2", name: "Tatte Bakery & Cafe", city: "Boston", primaryType: "bakery" }),
    ]);
    expect(scored[0].confidence).toBeLessThan(config.autoSaveThreshold);
  });

  it("stays below the threshold for two identical names in the same city", () => {
    const scored = scoreCandidates({ name: "Taverna Nikos", city_hint: "Athens" }, [
      place({ id: "n1", name: "Taverna Nikos", city: "Athens" }),
      place({ id: "n2", name: "Taverna Nikos", city: "Athens" }),
    ]);
    expect(scored[0].confidence).toBeLessThan(config.autoSaveThreshold);
  });

  it("still auto-saves when the runner-up is clearly worse", () => {
    const [top] = scoreCandidates({ name: "Kuro", city_hint: "Athens" }, [
      place({ id: "k", name: "Kuro", city: "Athens" }),
      place({ id: "z", name: "Zurbaran", city: "Athens" }),
    ]);
    expect(top.confidence).toBeGreaterThanOrEqual(config.autoSaveThreshold);
  });

  it("is low when the city is wrong", () => {
    const [top] = scoreCandidates({ name: "Nikos", city_hint: "Athens" }, [
      place({ id: "n", name: "Nikos", city: "Boston", country: "United States" }),
    ]);
    expect(top.confidence).toBeLessThan(config.autoSaveThreshold);
  });

  it("decides at exactly the threshold", () => {
    const t = config.autoSaveThreshold;
    expect(decide({ is_food_place: true }, [{ confidence: t }])).toBe("auto_save");
    expect(decide({ is_food_place: true }, [{ confidence: t - 0.001 }])).toBe("needs_review");
    expect(decide({ is_food_place: true }, [])).toBe("no_match");
    expect(decide({ is_food_place: false }, [{ confidence: 1 }])).toBe("not_food");
  });
});

describe("pipeline", () => {
  it("builds a city-biased query", () => {
    expect(buildQuery({ name: "Kuro", address_text: null, city_hint: "Athens" })).toBe("Kuro, Athens");
    expect(buildQuery({ name: "Kuro", address_text: "Veikou 12", city_hint: "Athens" })).toBe("Kuro, Veikou 12, Athens");
  });

  it("does not search for non-food places", async () => {
    let called = false;
    const o = await matchPlace(extracted({ name: "Acropolis Museum", is_food_place: false }), async () => {
      called = true;
      return [];
    });
    expect(o.decision).toBe("not_food");
    expect(called).toBe(false);
  });

  it("handles a multi-place screenshot and caps candidates at 3", async () => {
    const many = Array.from({ length: 5 }, (_, i) => place({ id: `p${i}`, name: `Kuro ${i}`, city: "Athens" }));
    const result = await runPipeline(Buffer.from(""), {
      extract: fakeExtract([
        extracted({ name: "Kuro", city_hint: "Athens", source_app: "tiktok" }),
        extracted({ name: "Linou Soumpasis", city_hint: "Athens", source_app: "tiktok" }),
      ]),
      search: fakeSearch({
        kuro: many,
        linou: [place({ id: "ls", name: "Linou Soumpasis & Sia", city: "Athens", neighborhood: "Psyrri" })],
      }),
    });
    expect(result.outcomes).toHaveLength(2);
    expect(result.outcomes[0].candidates).toHaveLength(config.maxCandidates);
    expect(result.outcomes[1].candidates[0].labels.neighborhood).toBe("Psyrri");
    expect(result.placesCalls).toBe(2);
    expect(result.costUsd.vision).toBeCloseTo((2500 * 2 + 300 * 10) / 1e6, 6);
    expect(result.costUsd.placesListPrice).toBeCloseTo(0.064, 6);
  });
});
