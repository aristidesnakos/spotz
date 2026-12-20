import { config } from "@/lib/config";

/** No auth: says which pieces are configured, never their values. */
export async function GET() {
  return Response.json({
    ok: true,
    visionModel: config.visionModel,
    autoSaveThreshold: config.autoSaveThreshold,
    configured: {
      anthropic: !!process.env.ANTHROPIC_API_KEY,
      googlePlaces: !!process.env.GOOGLE_PLACES_API_KEY,
      database: !!process.env.DATABASE_URL,
      blob: !!process.env.BLOB_READ_WRITE_TOKEN,
      apiToken: !!process.env.SPOTZ_API_TOKEN,
    },
  });
}
