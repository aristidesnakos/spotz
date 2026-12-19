import type { CaptureRow, PlaceRow } from "./db/repo";
import { screenshotPath } from "./server";

/** API shapes: screenshot URLs become authenticated app paths. */
export function captureView<T extends CaptureRow & { place?: PlaceRow | null }>(c: T) {
  const { raw_extraction, ...rest } = c;
  const raw = (raw_extraction ?? {}) as { place?: { name?: string } | null };
  return {
    ...rest,
    extracted_name: raw.place?.name ?? null,
    screenshot_url: screenshotPath(c.screenshot_url),
  };
}

export function placeView<T extends PlaceRow & { latest_screenshot_url?: string | null }>(p: T) {
  return {
    ...p,
    latest_screenshot_url: p.latest_screenshot_url ? screenshotPath(p.latest_screenshot_url) : null,
    google_maps_url: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(p.name)}&query_place_id=${encodeURIComponent(p.google_place_id)}`,
  };
}
