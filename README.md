# spotz
Screenshot of a food place (Google Maps, TikTok) in, dated listing with cuisine, neighborhood and been-there/want-to-try status out.

| Path | What |
|---|---|
| `ios/` | SwiftUI app + share extension (XcodeGen spec). See `ios/README.md`. |
| `app/` | Next.js route handlers (the API), deployed on Vercel |
| `src/lib/pipeline/` | screenshot → vision JSON → Places Text Search → score → labels |
| `src/lib/config.ts` | every tunable: model, threshold, weights, field mask, prices |
| `src/lib/cuisines.ts` | the fixed cuisine list and Places type mapping |
| `scripts/eval.ts` | M1 accuracy eval against `eval/labels.csv` |
| `app/s/[token]/` | public read-only share page (no screenshots) |
| `migrations/` | Postgres schema |
| `docs/LOG.md` | predictions and results per milestone |
| `docs/SETUP.md` | Vercel, Neon, Blob, keys |
| `docs/TESTFLIGHT.md` | getting the app onto your iPhone |
| `docs/LOCAL-SETUP-PROMPT.md` | one-time Mac setup, as a prompt for local Claude Code |
| `docs/APPSTORE.md` | store listing, privacy answers, screenshots |
| `.github/workflows/` | iOS simulator build + screenshots; TestFlight upload |

```sh
npm install
npm test          # 52 tests, no keys or network needed
npm run eval      # needs keys + labelled screenshots
```
