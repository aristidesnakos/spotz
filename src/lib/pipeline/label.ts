import { config } from "../config";
import {
  type Cuisine,
  type Kind,
  PRIMARY_TYPE_TO_CUISINE,
  isFoodType,
  kindFromTypes,
  toCuisine,
} from "../cuisines";
import type { PlaceResult } from "./places";

export interface Labels {
  neighborhood: string | null;
  /** True when no neighborhood-level component existed (Athens open question). */
  neighborhood_missing: boolean;
  city: string | null;
  country: string | null;
  country_code: string | null;
  cuisine: Cuisine;
  cuisine_secondary: Cuisine | null;
  cuisine_from: "places_type" | "vision_clues" | "kind_default";
  kind: Kind;
  is_food: boolean;
}

function component(p: PlaceResult, type: string) {
  return p.addressComponents?.find((c) => c.types.includes(type));
}

/** neighborhood → sublocality_level_1 → sublocality, else blank and flagged. */
export function neighborhoodOf(p: PlaceResult): string | null {
  for (const t of ["neighborhood", "sublocality_level_1", "sublocality"]) {
    const c = component(p, t);
    if (c?.longText) return c.longText;
  }
  return null;
}

export function cityOf(p: PlaceResult): string | null {
  for (const t of ["locality", "postal_town", "administrative_area_level_3", "administrative_area_level_2"]) {
    const c = component(p, t);
    if (c?.longText) return c.longText;
  }
  return null;
}

const KIND_DEFAULT_CUISINE: Record<Kind, Cuisine | null> = {
  restaurant: null,
  cafe: "Cafe",
  bar: "Bar/Cocktails",
  bakery: "Bakery",
};

export function labelPlace(p: PlaceResult, cuisineClues: string[]): Labels {
  const types = p.types ?? [];
  const kind = kindFromTypes(p.primaryType, types);
  const neighborhood = neighborhoodOf(p);
  const country = component(p, "country");

  const fromClues = [
    ...new Set(cuisineClues.map(toCuisine).filter((c): c is Cuisine => c !== null && c !== "Other")),
  ];
  const fromType = p.primaryType ? PRIMARY_TYPE_TO_CUISINE[p.primaryType] : undefined;

  let cuisine: Cuisine;
  let cuisine_from: Labels["cuisine_from"];
  if (fromType) {
    cuisine = fromType;
    cuisine_from = "places_type";
  } else if (fromClues.length) {
    cuisine = fromClues[0];
    cuisine_from = "vision_clues";
  } else {
    cuisine = KIND_DEFAULT_CUISINE[kind] ?? "Other";
    cuisine_from = "kind_default";
  }
  const cuisine_secondary = fromClues.find((c) => c !== cuisine) ?? null;

  return {
    neighborhood,
    neighborhood_missing: neighborhood === null,
    city: cityOf(p),
    country: country?.longText ?? null,
    country_code: country?.shortText ?? null,
    cuisine,
    cuisine_secondary,
    cuisine_from,
    kind,
    is_food: isFoodType([p.primaryType ?? "", ...types], config.barsInScope),
  };
}
