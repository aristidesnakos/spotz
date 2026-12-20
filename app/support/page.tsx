import type { Metadata } from "next";
import { connection } from "next/server";
import { contact, pageStyle } from "../_legal";

export const metadata: Metadata = { title: "Spotz support" };

export default async function Support() {
  await connection();
  return (
    <main style={pageStyle}>
      <h1>Spotz support</h1>
      <p>Spotz saves food and drink places from your screenshots, with the date you found them.</p>
      <h2>Common questions</h2>
      <h3>A screenshot said &ldquo;Not sure&rdquo;</h3>
      <p>Pick the right place from the up to three suggestions, or tap Not a place. Nothing is saved until you choose.</p>
      <h3>The date looks wrong</h3>
      <p>
        Spotz uses the date the screenshot was taken. If a shared image has no date in it, Spotz uses the upload time
        and says so on the place&rsquo;s page.
      </p>
      <h3>Two branches of a chain</h3>
      <p>Each branch is its own place. They are grouped under the chain name in the list.</p>
      <h3>&ldquo;Can&rsquo;t reach the server&rdquo;</h3>
      <p>Open Settings, check the server address and access token, and tap Test connection.</p>
      <h2>Contact</h2>
      <p>Write through {contact()}.</p>
      <p>
        <a href="/privacy">Privacy policy</a>
      </p>
    </main>
  );
}
