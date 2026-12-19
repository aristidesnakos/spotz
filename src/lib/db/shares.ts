import { randomBytes } from "node:crypto";
import type { Db } from "./db";
import { BadRequest, NotFound, type PlaceFilters, listPlaces } from "./repo";

export interface ShareRow {
  id: string;
  token: string;
  title: string;
  filters: PlaceFilters;
  include_notes: boolean;
  include_status: boolean;
  created_at: Date;
  revoked_at: Date | null;
}

const FILTER_KEYS = ["status", "cuisine", "kind", "city", "neighborhood", "chain", "q"] as const;

/** Keeps only known, non-empty string filters. */
export function cleanFilters(input: unknown): PlaceFilters {
  if (input == null) return {};
  if (typeof input !== "object" || Array.isArray(input)) throw new BadRequest("filters must be an object");
  const out: PlaceFilters = {};
  for (const [k, v] of Object.entries(input)) {
    if (!(FILTER_KEYS as readonly string[]).includes(k)) throw new BadRequest(`unknown filter: ${k}`);
    if (typeof v !== "string") throw new BadRequest(`filter ${k} must be a string`);
    if (v.trim()) out[k as keyof PlaceFilters] = v.trim();
  }
  return out;
}

/** "Athens · Want to try · Greek" when no title is given. */
export function defaultTitle(f: PlaceFilters): string {
  const status = f.status === "been_there" ? "Been there" : f.status === "want_to_try" ? "Want to try" : null;
  const parts = [f.neighborhood, f.city, f.chain, status, f.cuisine, f.kind, f.q && `"${f.q}"`].filter(Boolean);
  return parts.length ? `Spotz: ${parts.join(" · ")}` : "Spotz: all places";
}

export async function createShare(
  db: Db,
  input: { title?: string; filters?: unknown; include_notes?: boolean; include_status?: boolean },
) {
  const filters = cleanFilters(input.filters);
  const title = (input.title ?? "").trim().slice(0, 120) || defaultTitle(filters);
  // 128 bits, URL-safe: unguessable, so the link itself is the permission.
  const token = randomBytes(16).toString("base64url");
  const { rows } = await db.query<ShareRow>(
    `INSERT INTO shares (token, title, filters, include_notes, include_status)
     VALUES ($1, $2, $3, $4, $5) RETURNING *`,
    [token, title, JSON.stringify(filters), input.include_notes ?? true, input.include_status ?? true],
  );
  return rows[0];
}

export async function listShares(db: Db) {
  const { rows } = await db.query<ShareRow>(
    "SELECT * FROM shares WHERE revoked_at IS NULL ORDER BY created_at DESC",
  );
  return rows;
}

export async function revokeShare(db: Db, id: string) {
  const { rows } = await db.query<ShareRow>(
    "UPDATE shares SET revoked_at = COALESCE(revoked_at, now()) WHERE id = $1 RETURNING *",
    [id],
  );
  if (!rows[0]) throw new NotFound(`share ${id}`);
  return rows[0];
}

/** What a viewer of a share link may see. Built field by field: nothing else leaks. */
export interface SharedPlace {
  name: string;
  chain_name: string | null;
  neighborhood: string | null;
  city: string | null;
  country: string | null;
  cuisine: string;
  cuisine_secondary: string | null;
  kind: string;
  status: string | null;
  visited_at: Date | null;
  notes: string | null;
  google_maps_url: string;
}

export async function getSharedList(db: Db, token: string) {
  const { rows } = await db.query<ShareRow>(
    "SELECT * FROM shares WHERE token = $1 AND revoked_at IS NULL",
    [token],
  );
  const share = rows[0];
  if (!share) return null;
  const places = await listPlaces(db, share.filters);
  const shared: SharedPlace[] = places.map((p) => ({
    name: p.name,
    chain_name: p.chain_name,
    neighborhood: p.neighborhood,
    city: p.city,
    country: p.country,
    cuisine: p.cuisine,
    cuisine_secondary: p.cuisine_secondary,
    kind: p.kind,
    status: share.include_status ? p.status : null,
    visited_at: share.include_status ? p.visited_at : null,
    notes: share.include_notes ? p.notes : null,
    google_maps_url: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(p.name)}&query_place_id=${encodeURIComponent(p.google_place_id)}`,
  }));
  return { title: share.title, places: shared };
}
