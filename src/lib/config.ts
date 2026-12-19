/**
 * Every tunable in one place. Change a value here, rerun `npm run eval`.
 */
export const config = {
  /** Vision model for step 1. Set SPOTZ_VISION_MODEL to compare a second model. */
  visionModel: process.env.SPOTZ_VISION_MODEL ?? "claude-sonnet-5-5",
  /** Thinking depth for the vision step. Reading a screenshot is a simple task. */
  visionEffort: (process.env.SPOTZ_VISION_EFFORT ?? "low") as "low" | "medium" | "high",
  /** Long edge in px the screenshot is resized to before the vision call. */
  maxImageEdge: 1568,

  /** At or above this, a capture saves without asking. */
  autoSaveThreshold: Number(process.env.SPOTZ_AUTO_SAVE_THRESHOLD ?? 0.8),
  /** Candidates shown on an unsure review card. */
  maxCandidates: 3,
  /** Results requested from Text Search. */
  textSearchPageSize: 5,

  /** Confidence weights; they sum to 1. */
  weights: { name: 0.5, city: 0.2, food: 0.15, gap: 0.15 },
  /** Highest confidence allowed when the city hint contradicts the place's city. */
  cityMismatchCap: 0.6,
  /**
   * When the runner-up's score (before the gap term) is within this margin,
   * the match is ambiguous and confidence is capped at ambiguousCap.
   */
  ambiguousGap: 0.05,
  ambiguousCap: 0.7,

  /**
   * Cities a screenshot's city hint also covers, normalized (lowercase, Latin).
   * A place found in one of these scores 0.75 on city match instead of 0.
   */
  metroAreas: {
    athens: ["athina", "piraeus", "peiraias", "glyfada", "kallithea", "nea smyrni", "chalandri", "marousi", "kifisia"],
    boston: ["cambridge", "somerville", "brookline", "newton", "quincy", "chelsea"],
  } as Record<string, string[]>,

  /** Language for Places results, so address parts come back as "Athens", not "Αθήνα". */
  placesLanguage: "en",

  /** Bars are in scope by default (Ari hasn't confirmed). */
  barsInScope: true,

  /**
   * Places Text Search (New) field mask. The request is billed at the highest
   * tier asked for; these are all Pro-tier. Don't add rating/photos/reviews.
   */
  placesFieldMask: [
    "places.id",
    "places.displayName",
    "places.formattedAddress",
    "places.addressComponents",
    "places.location",
    "places.primaryType",
    "places.types",
    "places.businessStatus",
  ].join(","),

  /** List prices in USD, for the eval's cost column. */
  prices: {
    // per million tokens
    models: {
      "claude-sonnet-5-5": { input: 2, output: 10 },
      "claude-opus-5-5": { input: 4, output: 20 },
      "claude-haiku-5-5": { input: 0.1, output: 0.5 },
    } as Record<string, { input: number; output: number }>,
    /** Text Search Pro, per request, after the free monthly calls. */
    textSearchPro: 32 / 1000,
    textSearchProFreePerMonth: 5000,
  },
} as const;
