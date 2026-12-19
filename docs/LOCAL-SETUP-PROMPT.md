# One-time Mac setup: prompt for a local Claude Code session

Paste everything below the line into Claude Code running on your Mac. It walks you through
the steps only your Apple login can do, then writes the secrets straight into GitHub.
No secret passes through chat. When it's done, it prints a summary to paste back into
the cloud session.

---

You're helping me (Ari) with a one-time setup on my Mac for the iOS app **Spotz** (repo
`aristidesnakos/spotz`). After this, all development happens in Claude Code cloud sessions,
and GitHub Actions builds the app and uploads it to TestFlight. The workflow
`.github/workflows/testflight.yml` reads four repository secrets: `APPLE_TEAM_ID`,
`ASC_KEY_ID`, `ASC_ISSUER_ID`, `ASC_KEY_P8`. Background: `docs/TESTFLIGHT.md` on branch
`claude/determined-davinci-3t04uj`.

## Rules
- **Never print, cat, echo, copy to the clipboard or paste into chat the contents of the `.p8` file, or any token.**
  - Only ever pipe or redirect them straight into `gh secret set`.
  - You may print Key IDs, the Issuer ID and the Team ID; they aren't secret.
- I do every Apple and GitHub sign-in, 2FA prompt and click myself. Open the right page with `open <url>`, tell me exactly what to click, and wait for me to say "done".
- Ask before anything that changes something outside my Mac: changing repo visibility, merging branches, creating repos. One clear yes/no question each.
- Don't install anything other than `gh` (via Homebrew) without asking.

## Steps

1. **GitHub CLI.**
   - Check `gh --version` and `gh auth status`. If `gh` is missing, offer to `brew install gh`. If it isn't logged in, run `gh auth login` (web flow) and let me finish it.
   - Confirm access with `gh repo view aristidesnakos/spotz --json name,visibility`.

2. **Apple Team ID.**
   - Open https://developer.apple.com/account and have me read the Team ID from Membership details (10 characters).
   - Set it: `gh secret set APPLE_TEAM_ID -R aristidesnakos/spotz -b <TEAMID>`.

3. **Identifiers.** Open https://developer.apple.com/account/resources/identifiers/list and have me create:
   - The App Group `group.com.auspicious.spotz`, from the Identifiers dropdown → App Groups.
   - The App ID `com.auspicious.spotz` (explicit, "Spotz"), with **App Groups** enabled and set to that group.
   - The App ID `com.auspicious.spotz.share` ("Spotz Share"), with **App Groups** enabled and set to the same group.

   Skip any that already exist.

4. **App Store Connect app record.**
   - Open https://appstoreconnect.apple.com/apps. Have me click **+ → New App** and fill in:
     - iOS, name "Spotz" (fallback "Spotz: Food Screenshots"), English
     - bundle ID `com.auspicious.spotz`, SKU `spotz`, Full Access
   - Note the Apple ID number of the app it shows (in App Information).

5. **API key.**
   - Open https://appstoreconnect.apple.com/access/integrations/api. If there's a "Request Access" button, I click it first.
   - Under **Team Keys**, I click **+**, name it `GitHub CI`, access **Admin**, Generate, then **Download** (Apple allows only one download).
   - I read you the **Issuer ID** and the **Key ID**.
   - Find the file with `ls -t ~/Downloads/AuthKey_*.p8 | head -1`, then check it is a key without showing it: `head -1 <file>` must equal `-----BEGIN PRIVATE KEY-----`, and that line is the only one you may print.
   - Then:
     ```
     gh secret set ASC_KEY_P8    -R aristidesnakos/spotz < <file>
     gh secret set ASC_KEY_ID    -R aristidesnakos/spotz -b <KEYID>
     gh secret set ASC_ISSUER_ID -R aristidesnakos/spotz -b <ISSUERID>
     ```
   - Ask whether I want the `.p8` moved out of Downloads. I usually keep it in my password manager and delete the file: `rm` it once I confirm it's stored.

6. **Backend token.**
   - Generate the shared app token without showing it: `openssl rand -hex 32 | tr -d '\n' | pbcopy`.
   - Tell me to paste it now into my password manager as "Spotz API token". Later it goes into the Vercel env var `SPOTZ_API_TOKEN` and the app's Settings screen. Then clear the clipboard: `pbcopy < /dev/null`.
   - If I already have the Vercel CLI logged in and a Vercel project for spotz, offer instead to pipe the token straight into it, and don't keep a copy: `openssl rand -hex 32 | tr -d '\n' | vercel env add SPOTZ_API_TOKEN production`. If I take this route, I won't have the token to type into the app, so suggest the pbcopy route unless I say otherwise.

7. **Make the repo public** (free, unlimited macOS Actions minutes; nothing secret is in its history).
   - Ask me yes/no. If yes: `gh repo edit aristidesnakos/spotz --visibility public --accept-visibility-change-consequences`.

8. **Default branch.** GitHub only shows a "Run workflow" button for workflows that exist on the default branch (`main`). The app and workflows live on `claude/determined-davinci-3t04uj`.
   - Ask me yes/no whether to merge it into `main`. If yes, merge on GitHub so nothing local is needed:
     `gh api repos/aristidesnakos/spotz/merges -f base=main -f head=claude/determined-davinci-3t04uj -f commit_message="Merge Spotz app, backend and CI"`
   - If it reports a conflict, stop and tell me; don't resolve it here.

9. **Verify, without revealing values.**
   - `gh secret list -R aristidesnakos/spotz` shows the four names.
   - `gh repo view aristidesnakos/spotz --json visibility`.
   - `gh api repos/aristidesnakos/spotz/actions/workflows --jq '.workflows[].name'` lists "iOS build" and "TestFlight".
   - If I said yes in step 8, start the first build: `gh workflow run ios.yml -R aristidesnakos/spotz --ref main`.

## Finish
Print a short summary for me to paste into the cloud session, with no secrets in it:
- which secrets exist (names only)
- Team ID, Key ID, Issuer ID
- the app's Apple ID number, and whether the identifiers and app group exist
- repo visibility, whether `main` was merged, and the URL of any workflow run you started
- anything that failed or that I skipped
