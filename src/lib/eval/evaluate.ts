import { config } from "../config";
import { toCuisine } from "../cuisines";
import type { Candidate, PipelineResult, PlaceOutcome } from "../pipeline/pipeline";
import { nameSimilarity, normalizeName } from "../pipeline/score";

/** One row of eval/labels.csv. A screenshot with several places has several rows. */
export interface LabelRow {
  file: string;
  source_app: string; // google_maps | tiktok | instagram | other
  city: string;
  is_food_place: boolean;
  expected_name: string;
  expected_google_place_id: string;
  expected_neighborhood: string;
  expected_cuisine: string;
}

export function toLabelRow(r: Record<string, string>): LabelRow {
  const yes = (v: string | undefined) => !/^(no|n|false|0)$/i.test((v ?? "").trim());
  return {
    file: r.file ?? "",
    source_app: (r.source_app ?? "other").toLowerCase(),
    city: r.city ?? "",
    is_food_place: yes(r.is_food_place),
    expected_name: r.expected_name ?? "",
    expected_google_place_id: r.expected_google_place_id ?? "",
    expected_neighborhood: r.expected_neighborhood ?? "",
    expected_cuisine: r.expected_cuisine ?? "",
  };
}

export interface RowResult {
  label: LabelRow;
  outcome: PlaceOutcome | null;
  top: Candidate | null;
  place_correct: boolean;
  in_top3: boolean;
  auto_saved: boolean;
  neighborhood_correct: boolean | null; // null when place wrong or no label
  neighborhood_missing: boolean | null;
  cuisine_agrees: boolean | null;
  failure: string | null;
}

function candidateMatches(label: LabelRow, c: Candidate): boolean {
  if (label.expected_google_place_id) return c.google_place_id === label.expected_google_place_id;
  const nameOk = nameSimilarity(label.expected_name, c.name) >= 0.8;
  const city = normalizeName(label.city);
  const cityOk =
    !city ||
    normalizeName(`${c.labels.city ?? ""} ${c.address ?? ""}`).includes(city) ||
    (config.metroAreas[city] ?? []).some((m) => normalizeName(c.address ?? "").includes(m));
  return nameOk && cityOk;
}

/** Pairs each label row of a screenshot with the outcome whose name is closest. */
export function pairOutcomes(labels: LabelRow[], outcomes: PlaceOutcome[]) {
  const used = new Set<number>();
  return labels.map((label) => {
    let best = -1;
    let bestSim = -1;
    outcomes.forEach((o, i) => {
      if (used.has(i)) return;
      const sim = Math.max(
        nameSimilarity(label.expected_name, o.extracted.name),
        ...o.candidates.map((c) => nameSimilarity(label.expected_name, c.name)),
      );
      if (sim > bestSim) {
        bestSim = sim;
        best = i;
      }
    });
    if (best >= 0) used.add(best);
    return { label, outcome: best >= 0 ? outcomes[best] : null };
  });
}

export function scoreRow(label: LabelRow, outcome: PlaceOutcome | null, pipelineError?: string): RowResult {
  const base: RowResult = {
    label,
    outcome,
    top: outcome?.candidates[0] ?? null,
    place_correct: false,
    in_top3: false,
    auto_saved: outcome?.decision === "auto_save",
    neighborhood_correct: null,
    neighborhood_missing: null,
    cuisine_agrees: null,
    failure: null,
  };

  if (!label.is_food_place) {
    const rejected = !outcome || outcome.decision === "not_food";
    return { ...base, place_correct: rejected, in_top3: rejected, failure: rejected ? null : "non-food place not rejected" };
  }
  if (pipelineError) return { ...base, failure: `pipeline error: ${pipelineError}` };
  if (!outcome) return { ...base, failure: "vision step found no place" };
  if (outcome.decision === "not_food") return { ...base, failure: "wrongly marked not a food place" };
  if (outcome.candidates.length === 0) return { ...base, failure: `Text Search found nothing for "${outcome.query}"` };

  const place_correct = candidateMatches(label, outcome.candidates[0]);
  const in_top3 = outcome.candidates.some((c) => candidateMatches(label, c));
  const r: RowResult = { ...base, place_correct, in_top3 };

  if (!place_correct) {
    const why = in_top3
      ? "right place was a lower candidate"
      : nameSimilarity(label.expected_name, outcome.extracted.name) < 0.6
        ? `vision read the name as "${outcome.extracted.name}"`
        : !outcome.extracted.city_hint
          ? "no city hint; matched a same-named place elsewhere"
          : `wrong place: "${outcome.candidates[0].name}", ${outcome.candidates[0].address}`;
    r.failure = why + (r.auto_saved ? " (AUTO-SAVED WRONG)" : "");
    return r;
  }

  const top = outcome.candidates[0];
  r.neighborhood_missing = top.labels.neighborhood_missing;
  if (label.expected_neighborhood) {
    r.neighborhood_correct =
      !!top.labels.neighborhood &&
      nameSimilarity(label.expected_neighborhood, top.labels.neighborhood) >= 0.8;
  }
  if (label.expected_cuisine) {
    const want = toCuisine(label.expected_cuisine) ?? label.expected_cuisine;
    r.cuisine_agrees = top.labels.cuisine === want || top.labels.cuisine_secondary === want;
  }
  return r;
}

function pct(n: number, d: number) {
  return d === 0 ? "—" : `${Math.round((100 * n) / d)}% (${n}/${d})`;
}

export interface Summary {
  rows: RowResult[];
  screenshots: number;
  costs: { vision: number[]; places: number[] };
  latencyMs: number[];
}

export function isSocial(app: string) {
  return app === "tiktok" || app === "instagram";
}

/** The accuracy table, as markdown. */
export function renderTable(s: Summary): string {
  const food = s.rows.filter((r) => r.label.is_food_place);
  const gm = food.filter((r) => r.label.source_app === "google_maps");
  const social = food.filter((r) => isSocial(r.label.source_app));
  const right = food.filter((r) => r.place_correct);
  const nb = right.filter((r) => r.neighborhood_correct !== null);
  const cu = right.filter((r) => r.cuisine_agrees !== null);
  const auto = food.filter((r) => r.auto_saved);
  const nonFood = s.rows.filter((r) => !r.label.is_food_place);
  const count = (xs: RowResult[], f: (r: RowResult) => boolean) => xs.filter(f).length;
  const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
  const vision = avg(s.costs.vision);
  const places = avg(s.costs.places);

  const cities = [...new Set(right.map((r) => r.label.city).filter(Boolean))];

  const lines = [
    "| Measure | Prediction | Gate | Result |",
    "|---|---|---|---|",
    `| Correct place, Google Maps | 95% | ≥ 85% | ${pct(count(gm, (r) => r.place_correct), gm.length)} |`,
    `| Correct place, TikTok + Instagram | 70% | ≥ 55% | ${pct(count(social, (r) => r.place_correct), social.length)} |`,
    `| Right place in top 3 (one-tap fix), all | — | — | ${pct(count(food, (r) => r.in_top3), food.length)} |`,
    `| Auto-saved (confidence ≥ ${config.autoSaveThreshold}) | — | — | ${pct(auto.length, food.length)} |`,
    `| Auto-saved and correct (precision) | — | — | ${pct(count(auto, (r) => r.place_correct), auto.length)} |`,
    `| Correct neighborhood, given right place | 90% | — | ${pct(count(nb, (r) => !!r.neighborhood_correct), nb.length)} |`,
    `| Cuisine Ari agrees with, given right place | 80% | — | ${pct(count(cu, (r) => !!r.cuisine_agrees), cu.length)} |`,
    `| Non-food screenshots rejected | — | — | ${pct(count(nonFood, (r) => r.place_correct), nonFood.length)} |`,
    `| Cost per screenshot, list price | < $0.02 | — | $${(vision + places).toFixed(4)} (vision $${vision.toFixed(4)} + Places $${places.toFixed(4)}) |`,
    `| Cost per screenshot, within Places free tier | < $0.02 | — | $${vision.toFixed(4)} |`,
    `| Avg pipeline time | — | — | ${(avg(s.latencyMs) / 1000).toFixed(1)} s |`,
    "",
    "**Neighborhood present on the matched place, by city** (open question: Athens)",
    "",
    "| City | Has neighborhood |",
    "|---|---|",
    ...cities.map((c) => {
      const xs = right.filter((r) => r.label.city === c);
      return `| ${c} | ${pct(count(xs, (r) => r.neighborhood_missing === false), xs.length)} |`;
    }),
  ];

  const failures = s.rows.filter((r) => r.failure);
  if (failures.length) {
    lines.push("", "**Failures**", "", "| File | App | Expected | Why |", "|---|---|---|---|");
    for (const f of failures) {
      lines.push(`| ${f.label.file} | ${f.label.source_app} | ${f.label.expected_name || "(not food)"} | ${f.failure} |`);
    }
  }
  return lines.join("\n");
}

export function gate(s: Summary): { pass: boolean; reasons: string[] } {
  const food = s.rows.filter((r) => r.label.is_food_place);
  const rate = (xs: RowResult[]) => (xs.length ? xs.filter((r) => r.place_correct).length / xs.length : NaN);
  const gm = rate(food.filter((r) => r.label.source_app === "google_maps"));
  const so = rate(food.filter((r) => isSocial(r.label.source_app)));
  const reasons: string[] = [];
  if (!(gm >= 0.85)) reasons.push(`Google Maps correct place ${Number.isNaN(gm) ? "n/a" : Math.round(gm * 100) + "%"} < 85%`);
  if (!(so >= 0.55)) reasons.push(`TikTok/Instagram correct place ${Number.isNaN(so) ? "n/a" : Math.round(so * 100) + "%"} < 55%`);
  return { pass: reasons.length === 0, reasons };
}

export type { PipelineResult };
