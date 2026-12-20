import { randomUUID } from "node:crypto";
import { CUISINES, KINDS } from "../cuisines";
import type { Candidate, PipelineResult } from "../pipeline/pipeline";
import type { Db } from "./db";

export type DateSource = "photos" | "metadata" | "upload";
export type Status = "want_to_try" | "been_there";

export interface PlaceRow {
  id: string;
  google_place_id: string;
  name: string;
  chain_name: string | null;
  neighborhood: string | null;
  neighborhood_missing: boolean;
  city: string | null;
  country: string | null;
  lat: number | null;
  lng: number | null;
  address: string | null;
  cuisine: string;
  cuisine_secondary: string | null;
  kind: string;
  status: Status;
  visited_at: Date | null;
  first_seen_at: Date;
  notes: string | null;
  created_at: Date;
  updated_at: Date;
}

export interface CaptureRow {
  id: string;
  upload_id: string;
  place_index: number;
  place_id: string | null;
  screenshot_url: string;
  screenshot_taken_at: Date;
  date_source: DateSource;
  source_app: string | null;
  raw_extraction: unknown;
  candidates: Candidate[];
  match_confidence: number | null;
  decision: string | null;
  state: "pending" | "saved" | "rejected";
  reject_reason: string | null;
  created_place: boolean;
  created_at: Date;
}

export class NotFound extends Error {}
export class BadRequest extends Error {}

export interface NewUpload {
  screenshot_url: string;
  screenshot_taken_at: Date;
  date_source: DateSource;
  upload_id?: string;
}

/**
 * Stores one capture per place the pipeline found and auto-saves the confident
 * ones. A screenshot with no food place still gets one (rejected) row, so the
 * app can say "Not a food place".
 */
export async function createCaptures(db: Db, upload: NewUpload, result: PipelineResult) {
  const upload_id = upload.upload_id ?? randomUUID();
  const ids: string[] = [];
  await db.tx(async (tx) => {
    const outcomes = result.outcomes.length
      ? result.outcomes
      : [null];
    for (const [i, o] of outcomes.entries()) {
      const notFood = !o || o.decision === "not_food";
      const reason = !o ? (result.extract.error ? "extraction_failed" : "no_place_found") : notFood ? "not_food" : null;
      const { rows } = await tx.query<{ id: string }>(
        `INSERT INTO captures
           (upload_id, place_index, screenshot_url, screenshot_taken_at, date_source, source_app,
            raw_extraction, candidates, match_confidence, decision, state, reject_reason)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id`,
        [
          upload_id,
          i,
          upload.screenshot_url,
          upload.screenshot_taken_at,
          upload.date_source,
          o?.extracted.source_app ?? null,
          JSON.stringify({ place: o?.extracted ?? null, query: o?.query ?? null, model: result.extract.model, error: result.extract.error ?? null }),
          JSON.stringify(o?.candidates ?? []),
          o?.confidence ?? null,
          o?.decision ?? "no_place",
          reason ? "rejected" : "pending",
          reason,
        ],
      );
      ids.push(rows[0].id);
      if (o?.decision === "auto_save") {
        await saveCaptureTx(tx, rows[0].id, o.candidates[0].google_place_id);
      }
    }
  });
  return Promise.all(ids.map((id) => getCapture(db, id)));
}

export async function getCapture(db: Db, id: string) {
  const { rows } = await db.query<CaptureRow>("SELECT * FROM captures WHERE id = $1", [id]);
  if (!rows[0]) throw new NotFound(`capture ${id}`);
  const place = rows[0].place_id ? await getPlaceRow(db, rows[0].place_id) : null;
  return { ...rows[0], place };
}

export async function listCaptures(db: Db, state?: string) {
  const { rows } = await db.query<CaptureRow>(
    `SELECT * FROM captures ${state ? "WHERE state = $1" : ""} ORDER BY created_at DESC, place_index LIMIT 200`,
    state ? [state] : [],
  );
  return rows;
}

/** Confirm a capture as one of its candidates. */
export async function confirmCapture(db: Db, captureId: string, googlePlaceId: string) {
  await db.tx((tx) => saveCaptureTx(tx, captureId, googlePlaceId));
  return getCapture(db, captureId);
}

async function saveCaptureTx(tx: Db, captureId: string, googlePlaceId: string) {
  const { rows } = await tx.query<CaptureRow>("SELECT * FROM captures WHERE id = $1 FOR UPDATE", [captureId]);
  const cap = rows[0];
  if (!cap) throw new NotFound(`capture ${captureId}`);
  const c = cap.candidates.find((x) => x.google_place_id === googlePlaceId);
  if (!c) throw new BadRequest(`${googlePlaceId} is not a candidate of this capture`);

  // Re-confirming as a different place: undo the first link before making the new one.
  if (cap.state === "saved" && cap.place_id) await unlinkTx(tx, cap);

  // The merge rule: same Google place ID → same listing, earliest screenshot date wins.
  const ins = await tx.query<{ id: string; inserted: boolean }>(
    `INSERT INTO places
       (google_place_id, name, chain_name, neighborhood, neighborhood_missing, city, country,
        lat, lng, address, cuisine, cuisine_secondary, kind, first_seen_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
     ON CONFLICT (google_place_id) DO UPDATE SET
       first_seen_at = LEAST(places.first_seen_at, EXCLUDED.first_seen_at),
       chain_name    = COALESCE(places.chain_name, EXCLUDED.chain_name),
       updated_at    = now()
     RETURNING id, (xmax = 0) AS inserted`,
    [
      c.google_place_id,
      c.name,
      c.chain_name,
      c.labels.neighborhood,
      c.labels.neighborhood_missing,
      c.labels.city,
      c.labels.country,
      c.lat,
      c.lng,
      c.address,
      c.labels.cuisine,
      c.labels.cuisine_secondary,
      c.labels.kind,
      cap.screenshot_taken_at,
    ],
  );
  const { id: placeId, inserted } = ins.rows[0];

  await tx.query(
    `UPDATE captures SET place_id = $2, state = 'saved', reject_reason = NULL, created_place = $3 WHERE id = $1`,
    [captureId, placeId, inserted],
  );
  await linkChainTx(tx, placeId);
}

/**
 * Chains: branches stay separate listings but share chain_name. When the
 * vision step gave no chain hint, two places with the same name (different
 * Google IDs) are treated as branches of one chain.
 */
async function linkChainTx(tx: Db, placeId: string) {
  await tx.query(
    `WITH me AS (SELECT id, name, chain_name FROM places WHERE id = $1),
          same AS (
            SELECT p.id FROM places p, me
            WHERE p.id <> me.id AND lower(p.name) = lower(me.name)
          ),
          chain AS (
            SELECT COALESCE(
              (SELECT chain_name FROM me),
              (SELECT chain_name FROM places WHERE id IN (SELECT id FROM same) AND chain_name IS NOT NULL LIMIT 1),
              (SELECT name FROM me)
            ) AS name
          )
     UPDATE places SET chain_name = (SELECT name FROM chain), updated_at = now()
     WHERE chain_name IS NULL
       AND EXISTS (SELECT 1 FROM same)
       AND (id = $1 OR id IN (SELECT id FROM same))`,
    [placeId],
  );
}

/** Reject a pending capture, or Undo a saved one. */
export async function rejectCapture(db: Db, captureId: string, reason = "not_a_place") {
  await db.tx(async (tx) => {
    const { rows } = await tx.query<CaptureRow>("SELECT * FROM captures WHERE id = $1 FOR UPDATE", [captureId]);
    const cap = rows[0];
    if (!cap) throw new NotFound(`capture ${captureId}`);
    if (cap.state === "saved" && cap.place_id) await unlinkTx(tx, cap);
    await tx.query(
      `UPDATE captures SET state = 'rejected', place_id = NULL, created_place = false, reject_reason = $2 WHERE id = $1`,
      [captureId, reason],
    );
  });
  return getCapture(db, captureId);
}

/**
 * Detach a saved capture from its place. If no other screenshot points at the
 * place, the place goes too (it only existed because of this capture);
 * otherwise first_seen_at is recomputed from the screenshots that remain.
 */
async function unlinkTx(tx: Db, cap: CaptureRow) {
  const placeId = cap.place_id!;
  await tx.query(`UPDATE captures SET place_id = NULL, state = 'pending', created_place = false WHERE id = $1`, [cap.id]);
  const { rows } = await tx.query<{ n: number; first: Date | null }>(
    `SELECT count(*)::int AS n, min(screenshot_taken_at) AS first
       FROM captures WHERE place_id = $1 AND state = 'saved'`,
    [placeId],
  );
  if (rows[0].n === 0) {
    await tx.query("DELETE FROM places WHERE id = $1", [placeId]);
  } else {
    await tx.query("UPDATE places SET first_seen_at = $2, updated_at = now() WHERE id = $1", [placeId, rows[0].first]);
  }
}

async function getPlaceRow(db: Db, id: string) {
  const { rows } = await db.query<PlaceRow>("SELECT * FROM places WHERE id = $1", [id]);
  return rows[0] ?? null;
}

export interface PlaceFilters {
  status?: string;
  cuisine?: string;
  kind?: string;
  city?: string;
  neighborhood?: string;
  chain?: string;
  q?: string;
}

export async function listPlaces(db: Db, f: PlaceFilters = {}) {
  const where: string[] = [];
  const params: unknown[] = [];
  // Each "?" in a clause refers to the same single parameter.
  const add = (sql: string, v: unknown) => {
    params.push(v);
    where.push(sql.replaceAll("?", `$${params.length}`));
  };
  if (f.status) add("p.status = ?", f.status);
  if (f.cuisine) add("(p.cuisine = ? OR p.cuisine_secondary = ?)", f.cuisine);
  if (f.kind) add("p.kind = ?", f.kind);
  if (f.city) add("p.city = ?", f.city);
  if (f.neighborhood) add("p.neighborhood = ?", f.neighborhood);
  if (f.chain) add("p.chain_name = ?", f.chain);
  if (f.q) add("(p.name ILIKE ? OR p.chain_name ILIKE ?)", `%${f.q.replace(/[%_\\]/g, "\\$&")}%`);

  const { rows } = await db.query<PlaceRow & { screenshot_count: number; latest_screenshot_url: string | null }>(
    `SELECT p.*,
            (SELECT count(*)::int FROM captures c WHERE c.place_id = p.id AND c.state = 'saved') AS screenshot_count,
            (SELECT c.screenshot_url FROM captures c WHERE c.place_id = p.id AND c.state = 'saved'
               ORDER BY c.screenshot_taken_at DESC LIMIT 1) AS latest_screenshot_url
       FROM places p
       ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
      ORDER BY p.city NULLS LAST, p.neighborhood NULLS LAST, p.first_seen_at DESC`,
    params,
  );
  return rows;
}

export async function getPlace(db: Db, id: string) {
  const place = await getPlaceRow(db, id);
  if (!place) throw new NotFound(`place ${id}`);
  const { rows: captures } = await db.query<CaptureRow>(
    `SELECT * FROM captures WHERE place_id = $1 AND state = 'saved' ORDER BY screenshot_taken_at`,
    [id],
  );
  const { rows: branches } = place.chain_name
    ? await db.query<PlaceRow>(
        `SELECT * FROM places WHERE chain_name = $1 AND id <> $2 ORDER BY city, neighborhood, name`,
        [place.chain_name, id],
      )
    : { rows: [] as PlaceRow[] };
  return { ...place, captures, branches };
}

export interface PlacePatch {
  status?: Status;
  visited_at?: string | null;
  notes?: string | null;
  cuisine?: string;
  cuisine_secondary?: string | null;
  kind?: string;
  chain_name?: string | null;
  neighborhood?: string | null;
  name?: string;
}

export function validatePatch(p: PlacePatch) {
  if (p.status && p.status !== "want_to_try" && p.status !== "been_there") throw new BadRequest("bad status");
  if (p.cuisine && !(CUISINES as readonly string[]).includes(p.cuisine)) throw new BadRequest("cuisine not in list");
  if (p.cuisine_secondary && !(CUISINES as readonly string[]).includes(p.cuisine_secondary))
    throw new BadRequest("cuisine_secondary not in list");
  if (p.kind && !(KINDS as readonly string[]).includes(p.kind)) throw new BadRequest("bad kind");
}

/** Flipping to Been there records visited_at (now, unless given); flipping back clears it. */
export async function updatePlace(db: Db, id: string, patch: PlacePatch, now = new Date()) {
  validatePatch(patch);
  const cur = await getPlaceRow(db, id);
  if (!cur) throw new NotFound(`place ${id}`);

  const sets: string[] = [];
  const params: unknown[] = [id];
  const set = (col: string, v: unknown) => {
    params.push(v);
    sets.push(`${col} = $${params.length}`);
  };
  for (const col of ["notes", "cuisine", "cuisine_secondary", "kind", "chain_name", "neighborhood", "name"] as const) {
    if (patch[col] !== undefined) set(col, patch[col]);
  }
  if (patch.status !== undefined) {
    set("status", patch.status);
    if (patch.status === "been_there" && cur.status !== "been_there") {
      set("visited_at", patch.visited_at ? new Date(patch.visited_at) : now);
    } else if (patch.status === "want_to_try") {
      set("visited_at", null);
    }
  } else if (patch.visited_at !== undefined) {
    set("visited_at", patch.visited_at ? new Date(patch.visited_at) : null);
  }
  if (patch.neighborhood !== undefined) set("neighborhood_missing", !patch.neighborhood);
  if (!sets.length) return cur;
  sets.push("updated_at = now()");
  const { rows } = await db.query<PlaceRow>(`UPDATE places SET ${sets.join(", ")} WHERE id = $1 RETURNING *`, params);
  return rows[0];
}
