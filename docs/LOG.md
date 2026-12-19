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
