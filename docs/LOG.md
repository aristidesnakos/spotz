# Spotz build log

Each milestone: prediction before, result after, and what changes next time.
Newest entries at the bottom.

---

## 2026-12-19 — Session 1 setup

**Context.** This session runs in a Linux cloud container. There is no Xcode, no
simulator and no iPhone here, and Ari's Mac is not reachable from the session
(its Remote Control folders are not offered to cloud sessions). No Google
Places or Anthropic key is set, and the 40 labelled screenshots don't exist yet.

**Consequence.** Everything that runs on Linux gets built and tested here:
the pipeline, the eval script, the backend and its tests. Swift code is
written but cannot be compiled here; Ari builds it on the Mac. Each gate that
needs a device, keys or labels is marked **BLOCKED (needs Ari)**, not passed.

---

## M0 — Date check

**Prediction (written before building).**
- PhotoKit: 5 of 5 screenshots get `PHAsset.creationDate` (source `photos`).
- Share extension: 3 or fewer of 5 get a date from metadata. iOS screenshots
  are PNGs; I expect most to carry no EXIF `DateTimeOriginal`, but some may
  have a PNG `DateTime`/XMP `CreateDate` that ImageIO surfaces. If the share
  sheet hands over a re-encoded JPEG (TikTok/Instagram save path), the date
  will likely be the export time or missing.
- Risk I expect: the share extension sometimes receives a `UIImage` rather
  than a file URL, which has no metadata at all → `upload`.

**Built.** `ios/` — XcodeGen spec with one app target (`Spotz`) and one share
extension (`SpotzShare`). The app has a `DateCheckView` (M0 throwaway) that
lists the date and source for picked screenshots, and the extension writes its
own reading into the App Group so the app can show both side by side.

**Result.** BLOCKED (needs Ari): must be run on a real iPhone. Steps are in
`ios/README.md` → "M0 date check".

**Next time.** _(fill in after Ari's run)_

---

## M1 — Pipeline script

**Prediction (written before building).**
- Correct place: 95% on Google Maps screenshots, 70% on TikTok/Instagram.
- Correct neighborhood (given the right place): 90% overall; Athens lower,
  because Greek addresses often carry only the municipality.
- Cuisine Ari agrees with: 80%.
- Cost per screenshot: I expect the **spec's < $0.02 to fail at list price**.
  Vision on `claude-sonnet-5-5` is ~1.5k image tokens + ~1k prompt + ~300
  output ≈ $0.008. But the field mask needs `addressComponents`, `location`,
  `types`, which puts Text Search in the Pro tier: $0.032 per request at list
  price. Under the 5,000 free Pro calls a month it is $0. The eval prints both
  numbers so the gate is judged on the right one.
- Failure modes I expect: TikTok/Instagram screenshots with only a name and no
  city ("Taverna Nikos"); chains (several branches with the same name, so the
  gap term keeps confidence under 0.8, which is the intended behaviour);
  Greek-script names vs Latin display names on Places.

**Design choices made while building (easy to change, all in `src/lib/config.ts`).**
- City bias: the city hint is added to the Text Search query text. A true
  `locationBias` circle needs coordinates, which would mean a second paid
  geocoding call per screenshot; not worth it until the eval shows city misses.
- Confidence = 0.5·name similarity + 0.2·city match + 0.15·food type +
  0.15·gap to the runner-up. Name similarity transliterates Greek to Latin first.
- Images are resized to ≤1568 px on the long edge before the vision call
  (the model downsamples to that anyway; this keeps uploads small).

**Built.** `src/lib/pipeline/` (extract, places, label, score, pipeline),
`src/lib/eval/`, `scripts/eval.ts`, `eval/labels.csv` (header + format notes).
21 offline tests with a fake model and fake Places pass (`npm test`).

**What the offline tests already showed.**
- The first confidence formula would have **auto-saved an exact name in the
  wrong city** (0.5 name + 0 city + 0.15 food + 0.15 gap = 0.80, right on the
  threshold). Fixed with `cityMismatchCap: 0.6`: when the screenshot names a
  city and the place is elsewhere, it always goes to review.
- Two branches of a chain with the same name score ~0.72, so they go to
  review with both offered. That's the behaviour the chain rule wants.
- "wine bar" first matched Bar/Cocktails; the cuisine matcher now prefers the
  longest matching term.

**Result.** BLOCKED (needs Ari): the gate needs the 40 labelled screenshots
and both API keys. To run it:

```sh
cp .env.example .env.local   # fill ANTHROPIC_API_KEY and GOOGLE_PLACES_API_KEY
# put the screenshots in eval/screenshots/, one row per place in eval/labels.csv
npm install && npm run eval
```

The run costs roughly 40 × $0.008 ≈ $0.35 in model calls; the ~45 Places
calls are inside the free 5,000/month.

**Next time.** _(fill in after the first real run: which failure reason
dominates, the Athens neighborhood rate, and whether 0.8 is the right
threshold given the "auto-saved and correct" precision row.)_

---

## M2 — Backend

**Why build it before the M1 gate passes.** The M1 gate decides whether the
*matching* is good enough to build the app on. The backend's storage, merge
rule, chain rule and threshold handling don't depend on that number, and they
reuse the same pipeline code, so a bad M1 result changes `src/lib/pipeline/`
and `config.ts`, not the endpoints. The app (M3) waits for both gates.

**Prediction (written before building).**
- The merge rule fits in one `INSERT … ON CONFLICT (google_place_id)` that
  keeps `LEAST(first_seen_at)`; no application-side locking needed.
- The hardest part will be Undo on an auto-saved capture: if that capture
  created the place, the place must go; if it merged into an existing place,
  `first_seen_at` must be recomputed from the remaining screenshots.
- Tests run against PGlite (real Postgres compiled to WASM, in-process), so
  the SQL tested is the SQL Neon runs. I expect one or two Postgres-vs-PGlite
  differences at most.

**One deviation from the data model, on purpose.** A capture row is one
*place found in a screenshot*, not one screenshot: a "top 5 in Koukaki" TikTok
needs five candidate lists, five confidences and five confirm/reject buttons.
Rows from the same screenshot share `upload_id` and `screenshot_url`, so
"every screenshot of a place" and "every place in a screenshot" are both one
query.

**Built.** Route handlers in `app/` (Next.js 16), repo in `src/lib/db/`,
schema in `migrations/001_init.sql`, `npm run migrate`.

| Endpoint | Does |
|---|---|
| `POST /captures` | multipart `image`, `screenshot_taken_at`, `date_source`; stores a private Blob, runs the pipeline, auto-saves ≥ threshold |
| `GET /captures?state=pending` | review queue |
| `POST /captures/:id/confirm` | `{google_place_id}`, must be one of the capture's candidates |
| `POST /captures/:id/reject` | "Not a place" on pending; **Undo** on saved |
| `GET /places` | filters `status, cuisine (incl. 2nd tag), kind, city, neighborhood, chain, q` |
| `GET /places/:id` | detail with screenshots, dates and other branches |
| `PATCH /places/:id` | status (sets/clears `visited_at`), notes, labels; unknown fields → 400 |
| `GET /screenshots/…` | private Blob behind the bearer token |
| `GET /health` | no auth; which env vars are set (never their values) |

**Result.** PASS (offline): `npm test` → 45 of 45, `next build` succeeds.
Merge, chain, threshold and undo tests run real SQL on PGlite.

**Compared with the prediction.**
- Merge rule in one `INSERT … ON CONFLICT` with `LEAST(first_seen_at)`: as
  predicted. PGlite needed no workarounds at all (better than predicted).
- Undo was the fiddly part, as predicted; three tests cover create→undo,
  merge→undo, and undo of the *first* of two screenshots.
- **Not predicted:** the API test with two identical "Taverna Nikos" in
  Athens auto-saved the first one at 0.85. The gap term (weight 0.15) can't
  stop a perfect name + city + food match on its own. Fixed with an explicit
  ambiguity cap (`ambiguousGap 0.05 → cap 0.7`). This is the second scoring
  bug that a test found before any real screenshot did.

**Next time.** Write the adversarial scoring cases (same name same city, same
name other city, chain) as tests *before* choosing weights, not after.
Not yet done: deploying. It needs a Vercel project with Neon and Blob
attached and Ari's keys; steps in `docs/SETUP.md`.

---

## Change request — share lists with other people (2026-12-19)

**Decision (Ari).** Read-only **share links**. Screenshots are never shared.
Notes and status are shown by default, and each link can hide them.
This narrows the earlier "no public web app" decision: only `/s/<token>`
pages are public, and only while their link is on.

**Prediction (written before building).**
- A share should store a *filter*, not a copy, so the friend always sees the
  current list. Cost: one more table and one public page, with no change to
  places or captures.
- Main risk is leaking something private. The defence is building the shared
  rows field by field (allow-list) rather than stripping fields from a place.
- Second risk: the token leaking through the `Referer` header when a friend
  taps "Open in Google Maps".

**Built.**
- `migrations/002_shares.sql`, `src/lib/db/shares.ts`.
- `POST /shares` `{title?, filters, include_notes?, include_status?}` → link,
  `GET /shares`, `DELETE /shares/:id` (turns the link off). All need the bearer token.
- `GET /s/<token>`: public read-only page grouped by city → neighborhood,
  "Open in Google Maps" per place. `noindex, nofollow`, `referrer: no-referrer`,
  128-bit random token, 404 once revoked. Text in `rem`, so it follows the
  phone's text size. Status is a symbol plus words, never color alone.

**Result.** PASS. `npm test` → 52 of 52. An end-to-end run of the production
build (`next start` on PGlite over a Postgres socket) returned 200 for a live
link and 404 for revoked or unknown tokens. Chromium on an emulated iPhone
shows no `<img>` on the page, and the hidden-notes link shows neither notes
nor status. Screenshots: `docs/img/share-list.png`,
`docs/img/share-list-no-notes.png`, `docs/img/share-list-large-text.png` (200% text).

**Compared with the prediction.** As predicted, except the first screenshot
showed "Cafe · Cafe" (kind and cuisine repeating). The page now drops a
cuisine that only repeats the kind.

**Next time.** Kill test servers by PID, not by command name: `next start`
renames itself `next-server`, so `pkill -f "next start"` left an old server
answering on the port and the first re-check looked at a stale build.

**For M3.** The List screen gets a **Share** button that shares the current
filters: `POST /shares`, then the iOS share sheet with the URL. Settings gets
a "Shared links" list with a Turn off button for each.

---

## M3 + M4 — App and TestFlight pipeline (2026-12-19)

**Ari's decision.** "Go ahead and make a version on TestFlight that I can use,"
plus icons and App Store–ready assets. This overrides waiting for the M0/M1
gates. The gates still apply to judging the app's accuracy; they no longer
block building it.

**Prediction.**
- The app written without a compiler will **not** build cleanly on the first CI run. I expect 3–10 type errors, mostly SwiftUI signatures and initializer labels.
- Each round of fixes costs one CI run, about 10 Mac minutes, which is 100 minutes against the free tier.
- The TestFlight upload will need at least one retry for signing, because of the App Group on the extension.

**What was built.**
- **App screens:** Inbox (screenshot tray, limited/denied photo access), review card with Undo and up to 3 candidates, Places list (city → neighborhood, filters, search, swipe actions, share sheet), Map (pin shape shows status), Place detail, Settings (server, Keychain token, shared links).
- **Share extension** uploads straight to the backend.
- **Demo mode** (`-SpotzDemo YES`) for screenshots.
- **Icons** (light, dark, tinted), accent and launch colors, privacy manifests.
- **Workflows:** `ios.yml` (simulator build + 8 screenshots) and `testflight.yml` (archive + upload with an App Store Connect API key).
- **Backend:** `/privacy` and `/support` pages.
- **Docs:** `docs/TESTFLIGHT.md` and `docs/APPSTORE.md`.

**Result so far.**
- The first CI run **did not start**. GitHub said: "recent account payments have failed or your spending limit needs to be increased." That's a billing setting only Ari can change.
- Instead:
  - All 19 Swift files pass a tree-sitter syntax parse. The checker does flag a deliberately broken file.
  - A separate reviewer read every file against its call sites for type errors. It found **one certain compile error**: a `Box` type nested inside a generic function, which Swift rejects. It also found a missing `import PhotosUI`. Both are fixed.
- Backend: 52/52 tests pass. `next build` lists `/privacy` and `/support`, and both return 200.

**Compared with the prediction.** Can't compare yet: no compile has happened.
The review found fewer problems than I predicted (1 vs 3–10). A careful read still misses things a compiler would catch, so I'm keeping the 3–10 prediction until the first real build.

---

## Where things stand (end of session 1)

| Milestone | State | Waiting on |
|---|---|---|
| M0 date check | code written, not run | Ari: run on iPhone (`ios/README.md`) |
| M1 pipeline + eval | built, 21 offline tests pass | Ari: 40 labelled screenshots + both API keys |
| M2 backend + share links | built, 52 tests pass, builds | Ari: Vercel project, Neon, Blob, keys (`docs/SETUP.md`) |
| M3 app | written, syntax-checked, **not compiled** | GitHub billing (Mac runner), then CI fixes |
| M4 TestFlight | workflow + docs ready | Ari: steps in `docs/TESTFLIGHT.md` (Apple team, app record, API key, 4 secrets) |
