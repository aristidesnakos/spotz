import { config } from "../config";

/** The subset of a Places (New) result we ask for. */
export interface PlaceResult {
  id: string;
  displayName?: { text: string; languageCode?: string };
  formattedAddress?: string;
  addressComponents?: {
    longText: string;
    shortText?: string;
    types: string[];
    languageCode?: string;
  }[];
  location?: { latitude: number; longitude: number };
  primaryType?: string;
  types?: string[];
  businessStatus?: string;
}

export type SearchFn = (textQuery: string) => Promise<PlaceResult[]>;

/** Builds the Text Search query: name, any address text, then the city. */
export function buildQuery(p: {
  name: string;
  address_text: string | null;
  city_hint: string | null;
}): string {
  const parts = [p.name];
  if (p.address_text && !p.name.includes(p.address_text)) parts.push(p.address_text);
  if (p.city_hint && !parts.join(" ").toLowerCase().includes(p.city_hint.toLowerCase())) {
    parts.push(p.city_hint);
  }
  return parts.join(", ");
}

export const searchGooglePlaces: SearchFn = async (textQuery) => {
  const key = process.env.GOOGLE_PLACES_API_KEY;
  if (!key) throw new Error("GOOGLE_PLACES_API_KEY is not set");
  const res = await fetch("https://places.googleapis.com/v1/places:searchText", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Goog-Api-Key": key,
      "X-Goog-FieldMask": config.placesFieldMask,
    },
    body: JSON.stringify({
      textQuery,
      pageSize: config.textSearchPageSize,
      languageCode: config.placesLanguage,
    }),
  });
  if (!res.ok) {
    throw new Error(`Places Text Search ${res.status}: ${(await res.text()).slice(0, 300)}`);
  }
  const json = (await res.json()) as { places?: PlaceResult[] };
  return json.places ?? [];
};
