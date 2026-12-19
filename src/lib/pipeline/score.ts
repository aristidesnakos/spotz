import { config } from "../config";
import { isFoodType } from "../cuisines";
import { cityOf } from "./label";
import type { PlaceResult } from "./places";

const GREEK: Record<string, string> = {
  α: "a", β: "v", γ: "g", δ: "d", ε: "e", ζ: "z", η: "i", θ: "th", ι: "i", κ: "k",
  λ: "l", μ: "m", ν: "n", ξ: "x", ο: "o", π: "p", ρ: "r", σ: "s", ς: "s", τ: "t",
  υ: "y", φ: "f", χ: "ch", ψ: "ps", ω: "o",
};

/** Lowercase, strip accents, transliterate Greek, keep letters/digits/spaces. */
export function normalizeName(s: string): string {
  const lower = s.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
  // Common Greek digraphs first, so "ου" → "ou", "μπ" → "b".
  const digraphs = lower
    .replace(/ου/g, "ou")
    .replace(/μπ/g, "b")
    .replace(/ντ/g, "d")
    .replace(/γκ/g, "g")
    .replace(/αι/g, "ai")
    .replace(/ει/g, "ei")
    .replace(/οι/g, "oi");
  const latin = [...digraphs].map((ch) => GREEK[ch] ?? ch).join("");
  return latin
    .replace(/&/g, " and ")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .replace(/\s+/g, " ");
}

function bigrams(s: string): Map<string, number> {
  const m = new Map<string, number>();
  const t = s.replace(/ /g, "");
  for (let i = 0; i < t.length - 1; i++) {
    const g = t.slice(i, i + 2);
    m.set(g, (m.get(g) ?? 0) + 1);
  }
  return m;
}

/** Dice coefficient on character bigrams, with a boost when one name contains the other. */
export function nameSimilarity(a: string, b: string): number {
  const x = normalizeName(a);
  const y = normalizeName(b);
  if (!x || !y) return 0;
  if (x === y) return 1;
  const A = bigrams(x);
  const B = bigrams(y);
  let overlap = 0;
  let total = 0;
  for (const [g, n] of A) {
    overlap += Math.min(n, B.get(g) ?? 0);
    total += n;
  }
  for (const n of B.values()) total += n;
  const dice = total ? (2 * overlap) / total : 0;
  // "Kuro" vs "Kuro Ramen Bar": containment is strong evidence.
  const contains = x.includes(y) || y.includes(x) ? 0.85 : 0;
  return Math.max(dice, contains);
}

/** 1 if the city matches, 0 if it clearly doesn't, 0.5 if there's no hint. */
export function cityMatch(hint: string | null, p: PlaceResult): number {
  if (!hint) return 0.5;
  // "Athens, Greece" → "athens"
  const h = normalizeName(hint.split(",")[0]);
  if (!h) return 0.5;
  const city = normalizeName(cityOf(p) ?? "");
  const haystack = `${city} ${normalizeName(p.formattedAddress ?? "")}`.trim();
  if (!haystack) return 0.5;
  if (haystack.includes(h) || (city && h.includes(city))) return 1;
  // Hint names the metro area, place is in a neighbouring city (Boston → Cambridge).
  const metro = config.metroAreas[h] ?? [];
  if (metro.some((m) => haystack.includes(m))) return 0.75;
  return 0;
}

export interface ScoredCandidate {
  place: PlaceResult;
  name_similarity: number;
  city_match: number;
  is_food: number;
  /** Score before the gap term; used to rank. */
  base: number;
  confidence: number;
}

/**
 * Ranks candidates and gives each a 0–1 confidence:
 * name similarity, city match, food type, and the gap to the runner-up.
 */
export function scoreCandidates(
  extracted: { name: string; city_hint: string | null },
  places: PlaceResult[],
): ScoredCandidate[] {
  const w = config.weights;
  const baseWeight = w.name + w.city + w.food;
  const scored = places.map((place) => {
    const name_similarity = nameSimilarity(extracted.name, place.displayName?.text ?? "");
    const city_match = cityMatch(extracted.city_hint, place);
    const is_food = isFoodType([place.primaryType ?? "", ...(place.types ?? [])], config.barsInScope)
      ? 1
      : 0;
    const base = (w.name * name_similarity + w.city * city_match + w.food * is_food) / baseWeight;
    return { place, name_similarity, city_match, is_food, base, confidence: 0 };
  });
  scored.sort((a, b) => b.base - a.base);

  for (let i = 0; i < scored.length; i++) {
    const s = scored[i];
    // Gap: how far this one is ahead of the next best. A lone candidate gets the full gap.
    const other = i === 0 ? scored[1] : scored[0];
    const gap = other ? Math.max(0, s.base - other.base) : 1;
    const gapScore = Math.min(1, gap * 2);
    let c = w.name * s.name_similarity + w.city * s.city_match + w.food * s.is_food + w.gap * gapScore;
    // The screenshot names a city and this place is somewhere else: never auto-save.
    if (s.city_match === 0) c = Math.min(c, config.cityMismatchCap);
    // Runner-up is about as good ("Taverna Nikos" ×2 in one city): Ari must pick.
    if (other && Math.abs(s.base - other.base) < config.ambiguousGap) c = Math.min(c, config.ambiguousCap);
    s.confidence = round(c);
  }
  return scored;
}

function round(n: number) {
  return Math.round(n * 1000) / 1000;
}
