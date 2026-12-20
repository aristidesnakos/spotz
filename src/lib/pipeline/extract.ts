import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import sharp from "sharp";
import { z } from "zod";
import { config } from "../config";
import { CUISINES } from "../cuisines";

export const ExtractedPlace = z.object({
  name: z.string().describe("Place name exactly as shown, original script"),
  city_hint: z
    .string()
    .nullable()
    .describe("City the place is in, if the screenshot shows or strongly implies it"),
  address_text: z.string().nullable().describe("Any address or street text shown"),
  cuisine_clues: z
    .array(z.string())
    .describe("Words that hint at cuisine: menu items, category labels, hashtags"),
  source_app: z.enum(["google_maps", "tiktok", "instagram", "other"]),
  is_food_place: z
    .boolean()
    .describe("True for restaurants, cafes, bars and bakeries only"),
  chain_hint: z
    .string()
    .nullable()
    .describe("Brand name if this looks like one branch of a chain, else null"),
});
export type ExtractedPlace = z.infer<typeof ExtractedPlace>;

export const Extraction = z.object({
  places: z.array(ExtractedPlace),
});
export type Extraction = z.infer<typeof Extraction>;

export interface ExtractResult {
  extraction: Extraction;
  model: string;
  usage: { input_tokens: number; output_tokens: number };
  /** Set when the model declined or the output didn't parse. */
  error?: string;
}

export type ExtractFn = (image: Buffer) => Promise<ExtractResult>;

const SYSTEM = `You read phone screenshots and list the food or drink places they show.

A screenshot can come from Google Maps, TikTok, Instagram or another app. List every distinct place that the screenshot names (a "top 5" video can name five). Ignore places only mentioned in passing in comments.

For each place:
- name: as written on screen. Keep the original script (Greek stays Greek). Drop emoji and hashtags.
- city_hint: the city if the screenshot states it or makes it clear (address, caption, location tag, map labels). Otherwise null. Don't guess from the language alone.
- address_text: any street, neighborhood or address text shown, verbatim.
- cuisine_clues: short words that hint at cuisine (dish names, category labels such as "Ramen restaurant", hashtags). Prefer words from this list when they fit: ${CUISINES.join(", ")}.
- source_app: which app the screenshot is from, judged by its interface.
- is_food_place: true only for restaurants, cafes, bars and bakeries. Shops, hotels, museums, beaches and the like are false.
- chain_hint: the brand name if the place is clearly one branch of a chain, else null.

If the screenshot shows no place at all, return an empty list.`;

let client: Anthropic | null = null;
function getClient() {
  client ??= new Anthropic();
  return client;
}

/** Resize to the model's working size and re-encode as JPEG. */
export async function prepareImage(image: Buffer): Promise<Buffer> {
  return sharp(image)
    .rotate()
    .resize({
      width: config.maxImageEdge,
      height: config.maxImageEdge,
      fit: "inside",
      withoutEnlargement: true,
    })
    .jpeg({ quality: 85 })
    .toBuffer();
}

export const extractWithClaude: ExtractFn = async (image) => {
  const jpeg = await prepareImage(image);
  const model = config.visionModel;
  const response = await getClient().beta.messages.parse({
    model,
    max_tokens: 4000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: {
      effort: config.visionEffort,
      format: betaZodOutputFormat(Extraction),
    },
    system: SYSTEM,
    messages: [
      {
        role: "user",
        content: [
          {
            type: "image",
            source: { type: "base64", media_type: "image/jpeg", data: jpeg.toString("base64") },
          },
          { type: "text", text: "List the places in this screenshot." },
        ],
      },
    ],
  });

  const usage = {
    input_tokens: response.usage.input_tokens,
    output_tokens: response.usage.output_tokens,
  };
  if (response.stop_reason === "refusal" || !response.parsed_output) {
    return {
      extraction: { places: [] },
      model: response.model,
      usage,
      error: `vision step returned no parsable output (stop_reason=${response.stop_reason})`,
    };
  }
  return { extraction: response.parsed_output, model: response.model, usage };
};
