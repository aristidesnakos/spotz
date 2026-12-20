import { randomUUID } from "node:crypto";
import { createCaptures, listCaptures, type DateSource } from "@/lib/db/repo";
import { runPipeline } from "@/lib/pipeline/pipeline";
import { deps, handler, json } from "@/lib/server";
import { captureView } from "@/lib/views";

export const maxDuration = 60;

const MAX_BYTES = 15 * 1024 * 1024;
const SOURCES: DateSource[] = ["photos", "metadata", "upload"];

/** GET /captures?state=pending — the review queue. */
export const GET = handler(async (req: Request) => {
  const state = new URL(req.url).searchParams.get("state") ?? undefined;
  const db = await deps.db();
  return json({ captures: (await listCaptures(db, state)).map(captureView) });
});

/**
 * POST /captures — multipart form:
 *   image                (file, required)
 *   screenshot_taken_at  (ISO 8601; omitted → now, with date_source "upload")
 *   date_source          (photos | metadata | upload)
 * Stores the screenshot, runs the pipeline, auto-saves confident matches.
 */
export const POST = handler(async (req: Request) => {
  const form = await req.formData();
  const image = form.get("image");
  if (!(image instanceof File)) return json({ error: "image file is required" }, 400);
  if (image.size > MAX_BYTES) return json({ error: "image is larger than 15 MB" }, 413);
  if (image.type && !image.type.startsWith("image/")) return json({ error: "not an image" }, 400);

  const takenRaw = form.get("screenshot_taken_at");
  const taken = typeof takenRaw === "string" && takenRaw ? new Date(takenRaw) : null;
  if (taken && Number.isNaN(taken.getTime())) return json({ error: "bad screenshot_taken_at" }, 400);
  let source = (form.get("date_source") as DateSource | null) ?? (taken ? "metadata" : "upload");
  if (!SOURCES.includes(source)) return json({ error: "bad date_source" }, 400);
  if (!taken) source = "upload";

  const bytes = Buffer.from(await image.arrayBuffer());
  const uploadId = randomUUID();
  const ext = (image.type.split("/")[1] ?? "png").replace("jpeg", "jpg");
  const url = await deps.store.put(`screenshots/${uploadId}.${ext}`, bytes, image.type || "image/png");

  const result = await runPipeline(bytes, deps.pipeline);
  const db = await deps.db();
  const captures = await createCaptures(
    db,
    { upload_id: uploadId, screenshot_url: url, screenshot_taken_at: taken ?? new Date(), date_source: source },
    result,
  );
  return json({ upload_id: uploadId, captures: captures.map(captureView) }, 201);
});
