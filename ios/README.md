# Spotz iOS

One app target (`Spotz`) and one share extension (`SpotzShare`). No third-party
packages. The Xcode project is generated from `project.yml`, so it never
conflicts in git and stays small.

## One-time setup on the Mac

```sh
brew install xcodegen          # ~10 MB, the only tool added
cd ios
xcodegen generate              # writes Spotz.xcodeproj
open Spotz.xcodeproj
```

In Xcode → Signing & Capabilities, pick your team for both targets (or set
`DEVELOPMENT_TEAM` in `project.yml` once and regenerate). Automatic signing
registers the bundle IDs `com.auspicious.spotz` and `com.auspicious.spotz.share`
and the App Group `group.com.auspicious.spotz` the first time you build to a device.

## M0 date check (needs a real iPhone)

The simulator has no real screenshots, so run this on the phone.

1. Take 5 screenshots of food places on the phone (Google Maps, TikTok, Instagram).
2. Build and run the `Spotz` scheme on the iPhone. Allow Photos access
   (try "Limit Access" once too, to see the limited state).
3. Tick the 5 screenshots, tap **Read dates**. Each row shows the date, its
   source, and whether the file's own metadata has a date.
4. Open Photos, select the same 5 screenshots one at a time → Share → **Spotz**.
   The extension shows the date it read; tap Done.
   Also share 1–2 straight from TikTok/Instagram's own share sheet if they offer images.
5. Back in Spotz, pull to refresh. Copy the **Summary** block into `docs/LOG.md` under M0.

Gate: PhotoKit must date 5 of 5 from `photos`.
