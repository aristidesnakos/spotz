# Backend setup (Vercel + Neon + Blob)

Everything here is on free tiers. Ari does the steps marked **Ari**, because
they involve accounts, keys or terms of service.

1. **Ari:** import `aristidesnakos/spotz` as a new Vercel project (framework:
   Next.js, root directory: repo root). Hobby plan is enough.
2. **Ari:** in the project → Storage, add **Neon** (Postgres, free plan) and
   **Blob**. This sets `DATABASE_URL` and `BLOB_READ_WRITE_TOKEN`.
3. **Ari:** in Settings → Environment Variables, add (Production + Preview):
   - `ANTHROPIC_API_KEY` — from the Claude Console
   - `GOOGLE_PLACES_API_KEY` — Google Cloud project with **Places API (New)**
     enabled; restrict the key to that API. Set a daily quota cap in the
     Cloud console so nothing can exceed the free tier.
   - `SPOTZ_API_TOKEN` — any long random string, e.g. `openssl rand -hex 32`.
     The same value goes into the app's Settings screen once (it is stored in
     the iPhone Keychain).
4. Run the migration once from a laptop:
   ```sh
   npm i -g vercel && vercel link && vercel env pull .env.local
   npm install && npm run migrate
   ```
5. Deploy (push to `main`, or `vercel --prod`). Check
   `https://<project>.vercel.app/health`: every `configured` flag should be true.

Share links use the request's own domain. If you add a custom domain, set
`SPOTZ_PUBLIC_URL` (e.g. `https://spotz.example.com`) so links use it.

Optional tuning, no code change needed: `SPOTZ_AUTO_SAVE_THRESHOLD`,
`SPOTZ_VISION_MODEL`, `SPOTZ_VISION_EFFORT`.
