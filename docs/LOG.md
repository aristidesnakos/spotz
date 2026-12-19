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
