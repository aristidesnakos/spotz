import type { ExtractedPlace, ExtractFn } from "../src/lib/pipeline/extract";
import type { PlaceResult, SearchFn } from "../src/lib/pipeline/places";

export function place(p: {
  id: string;
  name: string;
  city?: string;
  country?: string;
  countryCode?: string;
  neighborhood?: string;
  sublocality?: string;
  primaryType?: string;
  types?: string[];
  address?: string;
  lat?: number;
  lng?: number;
}): PlaceResult {
  const components: NonNullable<PlaceResult["addressComponents"]> = [];
  if (p.neighborhood) components.push({ longText: p.neighborhood, types: ["neighborhood", "political"] });
  if (p.sublocality)
    components.push({ longText: p.sublocality, types: ["sublocality_level_1", "sublocality", "political"] });
  if (p.city) components.push({ longText: p.city, types: ["locality", "political"] });
  components.push({ longText: p.country ?? "Greece", shortText: p.countryCode ?? "GR", types: ["country", "political"] });
  return {
    id: p.id,
    displayName: { text: p.name },
    formattedAddress: p.address ?? `${p.name} St 1, ${p.city ?? ""}, ${p.country ?? "Greece"}`,
    addressComponents: components,
    location: { latitude: p.lat ?? 37.96, longitude: p.lng ?? 23.72 },
    primaryType: p.primaryType ?? "restaurant",
    types: p.types ?? [p.primaryType ?? "restaurant", "food", "point_of_interest", "establishment"],
    businessStatus: "OPERATIONAL",
  };
}

export function extracted(p: Partial<ExtractedPlace> & { name: string }): ExtractedPlace {
  return {
    city_hint: null,
    address_text: null,
    cuisine_clues: [],
    source_app: "google_maps",
    is_food_place: true,
    chain_hint: null,
    ...p,
  };
}

export function fakeExtract(places: ExtractedPlace[]): ExtractFn {
  return async () => ({
    extraction: { places },
    model: "claude-sonnet-5-5",
    usage: { input_tokens: 2500, output_tokens: 300 },
  });
}

/** Search that returns whatever results are registered for a substring of the query. */
export function fakeSearch(table: Record<string, PlaceResult[]>): SearchFn {
  return async (q) => {
    const key = Object.keys(table).find((k) => q.toLowerCase().includes(k.toLowerCase()));
    return key ? table[key] : [];
  };
}
