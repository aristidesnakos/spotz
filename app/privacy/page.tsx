import type { Metadata } from "next";
import { connection } from "next/server";
import { contact, pageStyle } from "../_legal";

export const metadata: Metadata = { title: "Spotz privacy policy" };

export default async function Privacy() {
  await connection();
  return (
    <main style={pageStyle}>
      <h1>Spotz privacy policy</h1>
      <p>Last updated 19 December 2026.</p>
      <p>
        Spotz turns screenshots of restaurants, cafes, bars and bakeries into a dated list of places. It has no
        accounts, no ads, no analytics and no tracking.
      </p>
      <h2>What leaves your phone</h2>
      <ul>
        <li>
          <strong>Screenshots you choose to import.</strong> Each one is sent to the Spotz server you set up, along
          with the date it was taken. The server stores it privately so you can see it on the place&rsquo;s page.
        </li>
        <li>
          <strong>To read a screenshot,</strong> the server sends the image to Anthropic&rsquo;s Claude API, and the
          place name and city it finds to the Google Places API. Neither keeps it for advertising.
        </li>
        <li>
          <strong>Your list</strong> (places, status, notes, dates) is stored in the server&rsquo;s database.
        </li>
      </ul>
      <h2>Photo library access</h2>
      <p>
        Spotz looks only at screenshots, only to show you the ones taken since your last import. Nothing is uploaded
        until you tap Import or share an image to Spotz.
      </p>
      <h2>Shared links</h2>
      <p>
        If you make a shared link, anyone with the link can see the places in it, with notes and status if you chose
        to include them. Screenshots are never shown. You can turn a link off at any time in Settings, and it stops
        working at once. Shared pages are hidden from search engines.
      </p>
      <h2>Deleting data</h2>
      <p>Undo removes a place you just saved. To delete everything, ask through {contact()}.</p>
      <h2>Contact</h2>
      <p>Questions: {contact()}.</p>
    </main>
  );
}
