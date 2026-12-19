# Getting Spotz onto your iPhone (TestFlight)

The build and upload run on GitHub's Mac runners, so you don't need Xcode on your Mac.
Steps 1–4 are once only. After that, every new build is step 5.

## 0. Before you start: GitHub billing

GitHub would not start the first Mac build: *"recent account payments have failed or your spending
limit needs to be increased."* Check **GitHub → Settings → Billing and plans**.

- Each Mac minute counts as 10 of the 2,000 free Actions minutes a private repository gets.
  That's about 200 Mac minutes a month.
- A build takes about 8–12 Mac minutes, so roughly 15 builds a month stay free.
- To go further, set a small spending limit (for example $5). Only you can decide that.

## 1. Apple Developer Program

Sign in at developer.apple.com with the Apple ID you'll use. Membership costs $99 a year.
Copy your **Team ID** from Membership details. It's 10 characters, like `AB12CD34EF`.

## 2. Create the app in App Store Connect

1. **Certificates, IDs & Profiles → Identifiers → +.** Make two App IDs and give each the
   **App Groups** capability with the group `group.com.auspicious.spotz`:
   - `com.auspicious.spotz`
   - `com.auspicious.spotz.share`

   (If you skip this, Xcode-managed signing will try to make them itself. Doing it by hand is more reliable.)
2. **App Store Connect → Apps → + → New App.** Choose:
   - Platform: iOS
   - Name: Spotz (if that's taken, try "Spotz: Food Screenshots")
   - Language: English
   - Bundle ID: `com.auspicious.spotz`
   - SKU: `spotz`

## 3. App Store Connect API key

**App Store Connect → Users and Access → Integrations → App Store Connect API → Team Keys → +.**
- Name: `GitHub CI`
- Access: **Admin** (signing needs to create certificates and profiles)

Download the `.p8` file. Apple lets you download it only once. Note the **Key ID** and the **Issuer ID**.

## 4. Add four secrets to GitHub

**github.com/aristidesnakos/spotz → Settings → Secrets and variables → Actions → New repository secret**

| Name | Value |
|---|---|
| `APPLE_TEAM_ID` | Team ID from step 1 |
| `ASC_KEY_ID` | Key ID from step 3 |
| `ASC_ISSUER_ID` | Issuer ID from step 3 |
| `ASC_KEY_P8` | the whole text of the `.p8` file, including the `BEGIN`/`END` lines |

## 5. Build and upload

**Actions → TestFlight → Run workflow.**
- Optionally, enter your Vercel URL (for example `https://spotz-xyz.vercel.app`) as the default server.
- Either way, you can change the server in the app's Settings.

The build number is the workflow run number. Apple processes the build for 5–30 minutes after the upload.

## 6. Install

1. In App Store Connect, open **TestFlight → Internal Testing → +**. Make a group, add yourself, and add the build.
   - The first time, answer the export compliance question: the app uses no non-exempt encryption. This is already set in Info.plist, so it should be skipped.
2. Install **TestFlight** from the App Store on your iPhone and accept the invite.
3. Open Spotz, then **Settings**:
   - Server: your Vercel URL
   - Token: the `SPOTZ_API_TOKEN` value
   - Tap **Test connection**

To use the share extension, share an image, tap **More** in the share sheet, and turn on Spotz.

## If something fails

- **The "iOS build" workflow** runs on every push that touches `ios/`. It compiles for the simulator and saves App Store screenshots as a downloadable artifact named `screenshots`.
- **"No profiles for 'com.auspicious.spotz'"**: the API key isn't Admin, or the App IDs from step 2 are missing.
- **"Missing secret"**: one of the four secrets in step 4 isn't set.
- **Upload rejected for a duplicate build number**: run the workflow again. Each run gets a new number.
