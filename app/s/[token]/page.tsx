import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { type SharedPlace, getSharedList } from "@/lib/db/shares";
import { deps } from "@/lib/server";

type Props = { params: Promise<{ token: string }> };

// Never indexed; never sends the link (which is the permission) to Google Maps as a Referer.
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { token } = await params;
  const list = TOKEN_RE.test(token) ? await getSharedList(await deps.db(), token) : null;
  return {
    title: list?.title ?? "Spotz",
    robots: { index: false, follow: false },
    referrer: "no-referrer",
  };
}

const TOKEN_RE = /^[A-Za-z0-9_-]{16,64}$/;

const KIND_LABEL: Record<string, string> = { restaurant: "Restaurant", cafe: "Cafe", bar: "Bar", bakery: "Bakery" };

/** "Restaurant · Greek, Taverna/Grill"; drops a cuisine that only repeats the kind ("Cafe · Cafe"). */
function describe(p: SharedPlace) {
  const kind = KIND_LABEL[p.kind] ?? p.kind;
  const cuisines = [p.cuisine, p.cuisine_secondary].filter((c): c is string => !!c && c !== kind && c !== "Other");
  return cuisines.length ? `${kind} · ${cuisines.join(", ")}` : kind;
}

function group(places: SharedPlace[]) {
  const byCity = new Map<string, Map<string, SharedPlace[]>>();
  for (const p of places) {
    const city = p.city ?? "Other";
    const hood = p.neighborhood ?? "Neighborhood unknown";
    if (!byCity.has(city)) byCity.set(city, new Map());
    const m = byCity.get(city)!;
    m.set(hood, [...(m.get(hood) ?? []), p]);
  }
  return byCity;
}

export default async function SharedList({ params }: Props) {
  await connection();
  const { token } = await params;
  if (!TOKEN_RE.test(token)) notFound();
  const list = await getSharedList(await deps.db(), token);
  if (!list) notFound();
  const groups = group(list.places);

  return (
    <main style={styles.main}>
      <h1 style={styles.h1}>{list.title}</h1>
      <p style={styles.meta}>
        {list.places.length} {list.places.length === 1 ? "place" : "places"} · read-only list shared from Spotz
      </p>
      {list.places.length === 0 && <p>No places in this list yet.</p>}
      {[...groups].map(([city, hoods]) => (
        <section key={city} aria-labelledby={`c-${city}`}>
          <h2 id={`c-${city}`} style={styles.h2}>{city}</h2>
          {[...hoods].map(([hood, places]) => (
            <section key={hood} aria-label={`${hood}, ${city}`}>
              <h3 style={styles.h3}>{hood}</h3>
              <ul style={styles.ul}>
                {places.map((p) => (
                  <li key={p.google_maps_url} style={styles.li}>
                    <p style={styles.name}>{p.name}</p>
                    <p style={styles.line}>
                      {describe(p)}
                      {p.chain_name && p.chain_name !== p.name ? ` · part of ${p.chain_name}` : ""}
                    </p>
                    {p.status && (
                      <p style={styles.line}>
                        {p.status === "been_there"
                          ? `✓ Been there${p.visited_at ? ` (${new Date(p.visited_at).toLocaleDateString("en-GB", { month: "short", year: "numeric" })})` : ""}`
                          : "☆ Want to try"}
                      </p>
                    )}
                    {p.notes && <p style={styles.notes}>“{p.notes}”</p>}
                    <a href={p.google_maps_url} rel="noreferrer noopener" style={styles.link}>
                      Open {p.name} in Google Maps
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </section>
      ))}
    </main>
  );
}

// Relative units so the browser's text-size setting scales everything; dark text on white.
const styles = {
  main: { maxWidth: "40rem", margin: "0 auto", padding: "1rem", fontFamily: "-apple-system, system-ui, sans-serif", color: "#111", background: "#fff", lineHeight: 1.45 },
  h1: { fontSize: "1.6rem", margin: "0.5rem 0" },
  h2: { fontSize: "1.35rem", marginTop: "1.75rem", borderBottom: "2px solid #111" },
  h3: { fontSize: "1.1rem", margin: "1rem 0 0.25rem" },
  meta: { fontSize: "1rem", color: "#333" },
  ul: { listStyle: "none", padding: 0, margin: 0 },
  li: { padding: "0.75rem 0", borderBottom: "1px solid #999" },
  name: { fontSize: "1.15rem", fontWeight: 600, margin: 0 },
  line: { fontSize: "1rem", margin: "0.15rem 0" },
  notes: { fontSize: "1rem", margin: "0.25rem 0", fontStyle: "italic" },
  link: { display: "inline-block", fontSize: "1rem", padding: "0.5rem 0", color: "#0a3d91", textDecoration: "underline" },
} as const;
