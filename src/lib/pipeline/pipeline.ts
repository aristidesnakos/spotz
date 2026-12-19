import { config } from "../config";
import type { ExtractFn, ExtractedPlace, ExtractResult } from "./extract";
import { type Labels, labelPlace } from "./label";
import { type SearchFn, buildQuery } from "./places";
import { scoreCandidates } from "./score";

export interface Candidate {
  google_place_id: string;
  name: string;
  address: string | null;
  lat: number | null;
  lng: number | null;
  business_status: string | null;
  chain_name: string | null;
  confidence: number;
  labels: Labels;
}

export type Decision = "auto_save" | "needs_review" | "not_food" | "no_match";

export interface PlaceOutcome {
  extracted: ExtractedPlace;
  query: string | null;
  decision: Decision;
  /** Top candidates, best first, at most config.maxCandidates. */
  candidates: Candidate[];
  confidence: number;
}

export interface PipelineResult {
  extract: ExtractResult;
  outcomes: PlaceOutcome[];
  placesCalls: number;
  costUsd: { vision: number; placesListPrice: number };
}

export interface PipelineDeps {
  extract: ExtractFn;
  search: SearchFn;
}

/** Decision rule, kept separate so it can be tested on its own. */
export function decide(
  extracted: Pick<ExtractedPlace, "is_food_place">,
  candidates: Pick<Candidate, "confidence">[],
  threshold = config.autoSaveThreshold,
): Decision {
  if (!extracted.is_food_place) return "not_food";
  if (candidates.length === 0) return "no_match";
  return candidates[0].confidence >= threshold ? "auto_save" : "needs_review";
}

export async function matchPlace(extracted: ExtractedPlace, search: SearchFn): Promise<PlaceOutcome> {
  if (!extracted.is_food_place) {
    return { extracted, query: null, decision: "not_food", candidates: [], confidence: 0 };
  }
  const query = buildQuery(extracted);
  const results = await search(query);
  const scored = scoreCandidates(extracted, results).slice(0, config.maxCandidates);
  const candidates: Candidate[] = scored.map((s) => ({
    google_place_id: s.place.id,
    name: s.place.displayName?.text ?? extracted.name,
    address: s.place.formattedAddress ?? null,
    lat: s.place.location?.latitude ?? null,
    lng: s.place.location?.longitude ?? null,
    business_status: s.place.businessStatus ?? null,
    chain_name: extracted.chain_hint,
    confidence: s.confidence,
    labels: labelPlace(s.place, extracted.cuisine_clues),
  }));
  return {
    extracted,
    query,
    decision: decide(extracted, candidates),
    candidates,
    confidence: candidates[0]?.confidence ?? 0,
  };
}

export function visionCost(model: string, usage: { input_tokens: number; output_tokens: number }) {
  const p = config.prices.models[model] ?? config.prices.models[config.visionModel];
  if (!p) return 0;
  return (usage.input_tokens * p.input + usage.output_tokens * p.output) / 1_000_000;
}

/** extract → match → label for one screenshot. */
export async function runPipeline(image: Buffer, deps: PipelineDeps): Promise<PipelineResult> {
  const extract = await deps.extract(image);
  const outcomes: PlaceOutcome[] = [];
  let placesCalls = 0;
  for (const p of extract.extraction.places) {
    const outcome = await matchPlace(p, deps.search);
    if (outcome.query) placesCalls++;
    outcomes.push(outcome);
  }
  return {
    extract,
    outcomes,
    placesCalls,
    costUsd: {
      vision: visionCost(extract.model, extract.usage),
      placesListPrice: placesCalls * config.prices.textSearchPro,
    },
  };
}
