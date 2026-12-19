# App Store listing (draft)

You can paste this into App Store Connect. TestFlight needs only the privacy answers and the
"What to Test" note. Everything else is for when Spotz goes public.

## Identity

| Field | Value | Limit |
|---|---|---|
| Name | Spotz | 30 |
| Subtitle | Screenshots to a food list | 30 |
| Category | Food & Drink (secondary: Travel) | |
| Age rating | 4+ (no objectionable content) | |
| Price | Free | |
| Privacy policy URL | `https://<your-vercel-app>/privacy` | |
| Support URL | `https://<your-vercel-app>/support` | |

**Keywords** (100 characters, comma separated, no spaces):
`restaurant,cafe,bar,bakery,wishlist,screenshot,foodie,places,tiktok,instagram,maps,eat,list,saved`

**Promotional text** (170 characters):
> Screenshot a place you want to try. Spotz finds it, files it by neighborhood, and remembers when you found it.

## Description

> You screenshot restaurants from TikTok, Instagram and Google Maps, and they get lost in your camera roll. Spotz turns them into a list.
>
> • Import your recent screenshots, or share one straight to Spotz.
> • Spotz reads the place, finds it on Google Maps, and files it by city and neighborhood, with a cuisine.
> • Every place keeps the date you found it.
> • Mark places Want to try or Been there with one swipe.
> • See everything on a map, filter by city, cuisine or status, and search.
> • Branches of a chain stay separate but grouped.
> • Share a read-only link to a list, such as "Athens · Want to try", with a friend. Your screenshots stay private.
>
> Restaurants, cafes, bars and bakeries only. Anything else is skipped.

## Screenshots

The **iOS build** workflow saves 6.9-inch screenshots (1320 × 2868, iPhone Pro Max) of demo data in its
`screenshots` artifact. App Store Connect needs at least 3 at this size. Suggested order and captions:

1. `1-places`: "Every screenshot, filed by neighborhood"
2. `2-map`: "Want to try ☆ and Been there ✓ at a glance"
3. `3-detail`: "Remembers when you found it"
4. `4-share`: "Share a list, not your screenshots"
5. `7-places-dark`: dark mode

`8-places-large-text` is an accessibility check, not for the store.

## App Privacy answers

These describe the app as built: there's no tracking, and data goes only to the user's own server.

- **Do you or your third-party partners collect data?** Yes.
- **Photos or Videos**: collected. Used for App Functionality. *Not* linked to identity. *Not* used for tracking.
- **Other User Content** (notes): collected. App Functionality. Not linked. Not tracking.
- Everything else (location, contacts, identifiers, usage data, diagnostics): **not collected**.

These match `ios/Spotz/PrivacyInfo.xcprivacy`.

## TestFlight "What to Test"

> Import recent screenshots from the Inbox, or share one to Spotz. Check that the right place is found and dated, try Undo, swipe to Been there, and make a shared link.

## Before going public (open items)

- **Sign in with your own server.** Right now each person needs their own backend and token. For a public app, the backend needs accounts.
- **Private messages in screenshots.** Crop or blur before a second user exists (from the original brief).
- **Google Places terms** limit how long place details can be cached. Check this before public release (open question in `LOG.md`).
- Apple review will need a demo server and token. You enter these in App Review Information.
