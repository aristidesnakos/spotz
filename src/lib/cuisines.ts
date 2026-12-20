/**
 * The fixed cuisine list (Ari hasn't confirmed it yet; edit freely).
 * A place gets one of these, plus an optional second tag from the same list.
 */
export const CUISINES = [
  "Greek",
  "Taverna/Grill",
  "Seafood",
  "Italian",
  "Pizza",
  "French",
  "Spanish",
  "Middle Eastern",
  "Turkish",
  "Lebanese",
  "Indian",
  "Thai",
  "Vietnamese",
  "Chinese",
  "Japanese",
  "Sushi",
  "Ramen",
  "Korean",
  "Mexican",
  "Latin American",
  "American",
  "Burgers",
  "BBQ",
  "Steakhouse",
  "Vegan/Vegetarian",
  "Bakery",
  "Cafe",
  "Brunch",
  "Dessert/Ice cream",
  "Bar/Cocktails",
  "Wine bar",
  "Other",
] as const;

export type Cuisine = (typeof CUISINES)[number];

export const KINDS = ["restaurant", "cafe", "bar", "bakery"] as const;
export type Kind = (typeof KINDS)[number];

/**
 * Google Places `primaryType` → cuisine. Types not listed here are "generic"
 * (e.g. `restaurant`, `food`), and the vision model's clues decide instead.
 */
export const PRIMARY_TYPE_TO_CUISINE: Record<string, Cuisine> = {
  greek_restaurant: "Greek",
  mediterranean_restaurant: "Greek",
  seafood_restaurant: "Seafood",
  italian_restaurant: "Italian",
  pizza_restaurant: "Pizza",
  french_restaurant: "French",
  spanish_restaurant: "Spanish",
  tapas_restaurant: "Spanish",
  middle_eastern_restaurant: "Middle Eastern",
  falafel_restaurant: "Middle Eastern",
  turkish_restaurant: "Turkish",
  kebab_shop: "Turkish",
  lebanese_restaurant: "Lebanese",
  indian_restaurant: "Indian",
  thai_restaurant: "Thai",
  vietnamese_restaurant: "Vietnamese",
  chinese_restaurant: "Chinese",
  dim_sum_restaurant: "Chinese",
  japanese_restaurant: "Japanese",
  sushi_restaurant: "Sushi",
  ramen_restaurant: "Ramen",
  korean_restaurant: "Korean",
  mexican_restaurant: "Mexican",
  brazilian_restaurant: "Latin American",
  peruvian_restaurant: "Latin American",
  argentinian_restaurant: "Latin American",
  latin_american_restaurant: "Latin American",
  american_restaurant: "American",
  hamburger_restaurant: "Burgers",
  barbecue_restaurant: "BBQ",
  steak_house: "Steakhouse",
  vegan_restaurant: "Vegan/Vegetarian",
  vegetarian_restaurant: "Vegan/Vegetarian",
  bakery: "Bakery",
  cafe: "Cafe",
  coffee_shop: "Cafe",
  brunch_restaurant: "Brunch",
  breakfast_restaurant: "Brunch",
  dessert_shop: "Dessert/Ice cream",
  dessert_restaurant: "Dessert/Ice cream",
  ice_cream_shop: "Dessert/Ice cream",
  bar: "Bar/Cocktails",
  cocktail_bar: "Bar/Cocktails",
  pub: "Bar/Cocktails",
  wine_bar: "Wine bar",
};

/** Places types that mean "this is a food or drink place". */
const FOOD_TYPES = new Set<string>([
  "restaurant",
  "food",
  "meal_takeaway",
  "meal_delivery",
  "cafe",
  "coffee_shop",
  "bakery",
  "bar",
  "pub",
  "wine_bar",
  "cocktail_bar",
  "night_club",
  "ice_cream_shop",
  "dessert_shop",
  "confectionery",
  "food_court",
  "deli",
  "sandwich_shop",
  ...Object.keys(PRIMARY_TYPE_TO_CUISINE),
]);

const BAR_TYPES = new Set(["bar", "pub", "wine_bar", "cocktail_bar", "night_club"]);
const CAFE_TYPES = new Set(["cafe", "coffee_shop", "tea_house"]);
const BAKERY_TYPES = new Set(["bakery"]);

export function isFoodType(types: string[], barsInScope = true): boolean {
  return types.some((t) => {
    if (!FOOD_TYPES.has(t) && !t.endsWith("_restaurant")) return false;
    if (!barsInScope && BAR_TYPES.has(t)) return false;
    return true;
  });
}

/** Kind from primaryType first, then the type list. Defaults to restaurant. */
export function kindFromTypes(primaryType: string | undefined, types: string[]): Kind {
  const order = [primaryType, ...types].filter((t): t is string => !!t);
  for (const t of order) {
    if (t.endsWith("_restaurant") || t === "restaurant") return "restaurant";
    if (BAKERY_TYPES.has(t)) return "bakery";
    if (CAFE_TYPES.has(t)) return "cafe";
    if (BAR_TYPES.has(t)) return "bar";
  }
  return "restaurant";
}

const CUISINE_PARTS = CUISINES.flatMap((c) =>
  c
    .toLowerCase()
    .split("/")
    .filter((part) => part.length >= 3)
    .map((part) => ({ part, cuisine: c as Cuisine })),
).sort((a, b) => b.part.length - a.part.length);

/** Match free text ("ramen", "Greek taverna") to the fixed list, or null. */
export function toCuisine(text: string): Cuisine | null {
  const t = text.trim().toLowerCase();
  if (!t) return null;
  const exact = CUISINES.find((c) => c.toLowerCase() === t);
  if (exact) return exact;
  // Each part of "Taverna/Grill" counts on its own; longest part wins, so
  // "wine bar" is Wine bar, not Bar/Cocktails.
  for (const { part, cuisine } of CUISINE_PARTS) {
    if (t.includes(part)) return cuisine;
  }
  const synonyms: Record<string, Cuisine> = {
    souvlaki: "Taverna/Grill",
    gyro: "Taverna/Grill",
    grill: "Taverna/Grill",
    mezze: "Greek",
    meze: "Greek",
    fish: "Seafood",
    coffee: "Cafe",
    espresso: "Cafe",
    pastry: "Bakery",
    bread: "Bakery",
    gelato: "Dessert/Ice cream",
    cocktail: "Bar/Cocktails",
    pub: "Bar/Cocktails",
    taco: "Mexican",
    burger: "Burgers",
    steak: "Steakhouse",
    vegan: "Vegan/Vegetarian",
    vegetarian: "Vegan/Vegetarian",
    breakfast: "Brunch",
    noodle: "Ramen",
  };
  for (const [k, v] of Object.entries(synonyms)) if (t.includes(k)) return v;
  return null;
}
