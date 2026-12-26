# Tiny Rugby Simulator: getting it onto Google Play

Prepared overnight on 2026-12-02 while Rocky slept. Everything that could be done without him is done; the
steps that need him (accounts, installing Android Studio, the upload key, the uploads themselves) are
listed in order below. Decisions taken on his behalf are at the end, for review.

## International release

The eight screenshots show international play. Only standalone World Championship saves appear in this release. Version 1.0 uses Android API 36. Developer account RockyPlayDev was verified on 2 December 2026; confirm the existing Play Console app and upload-key status before creating or signing a release.

## Where things are
| What | Where |
|---|---|
| App ID (permanent after first upload) | `tinyrugbysimulator.game` |
| App name on the phone | Tiny Rugby (launcher) / Tiny Rugby Simulator |
| Version | versionName 1.0, versionCode 1 (`android/app/build.gradle`); bump versionCode for every upload |
| 512 x 512 icon | `store/icon-512.png` |
| Feature graphic 1024 x 500 | `store/feature-graphic.png` |
| Phone screenshots (1920 x 1080) | `store/screenshots/` (8). Regenerate: `STORE=1 TRS_SAFE=1 npx vitest run tests/store.test.ts` |
| Privacy policy | `store/privacy-policy.html` (needs a public web address: see step 4) |
| Listing text, data safety, content rating answers | below |

## What Rocky needs to do, in order
1. **Google Play developer account**: RockyPlayDev already exists and was identity-verified. Sign in to the existing account and verify whether the app already has an upload key or bundle.
2. **Install Android Studio** on a computer allowed to download it (developer.android.com/studio). On the Harrows PC the network inspects secure traffic, so Java and Gradle downloads fail certificate checks; that is for IT or a home computer, and was deliberately not worked around overnight.
3. **Make the upload key**, once, and keep it safe for ever (a lost key means asking Google to reset it). In Android Studio: Build > Generate Signed App Bundle > Create new. Or with the JDK that comes with it:
   `keytool -genkeypair -v -keystore tiny-rugby-upload.jks -alias upload -keyalg RSA -keysize 2048 -validity 10000`
   Then create `android/keystore.properties` (it is gitignored; never commit it):
   ```
   storeFile=C:/path/to/tiny-rugby-upload.jks
   storePassword=...
   keyAlias=upload
   keyPassword=...
   ```
   Back up the .jks file and the passwords somewhere other than this PC (a password manager).
4. **Put the privacy policy online.** Easiest: in the GitHub repo TheRock1801/Games, Settings > Pages > "Deploy from a branch", branch main, folder / (root). The policy is then at
   `https://therock1801.github.io/Games/tiny-rugby-simulator/store/privacy-policy.html`
   (The repository is public, but this URL returned 404 on 27 December. Enable and verify an authorized static HTML host before supplying the policy address to Google Play; the source HTML is bundled in this release pack.)
5. **Build the release:** `npm run android` (builds the game and copies it in), then in Android Studio open the `android` folder (`npm run android:open`) and Build > Generate Signed App Bundle > release. The .aab file is what gets uploaded. Try it on a phone first: Run with the phone plugged in (USB debugging on).
6. **In Play Console:** create the app (name "Tiny Rugby Simulator", game, free), fill in the store listing from below, upload the images, do the content rating and data safety forms with the answers below, set the privacy policy address, target audience 13+.
7. **Closed testing first (required for new personal accounts):** at least 12 testers opted in for 14 days in a row before Google allows a production release. Upload the .aab to a closed testing track and invite 12+ people by email (friends, family, the office). After the 14 days, apply for production access.

## Store listing text
**App name** (30 max): Tiny Rugby Simulator

**Short description** (80 max): Retro pixel rugby: run, pass and kick your nation to glory with two thumbs.

**Full description:**
> Tiny Rugby Simulator is pocket-sized rugby with real tactics.
>
> Left thumb runs. Right thumb passes and kicks: pull back and let go, and the ball goes exactly where the dotted line shows. Throw a long pass over the top to your winger, chip over the defence and chase it, drive your forwards over from five metres out, or slot the conversion off the post.
>
> • Choose from 24 nations and lead your team through the World Championship
> • Every match played on the pitch: rucks, scrums, lineouts, mauls, kick-offs and counter-attacks
> • Battle through the pool stage, round of 16, quarter-finals, semi-finals and final
> • Wind, tired legs and goal-line defence to deal with
> • Plays offline. No adverts, no accounts, no data collected
>
> Built for phones in landscape with two thumbs.
>
> Tiny Rugby Simulator is an independently developed rugby game using country names and fictional players. It is not affiliated with or endorsed by any professional rugby organisation.

**Category:** Game > Sports. **Tags:** rugby, sports, retro, pixel, international. **Price:** free.

## Data safety form answers
- Does the app collect or share any of the required user data types? **No.**
- (Tournament saves and game settings stay in local app storage; Android app backup and device-transfer are opted out, and the app sends nothing to an external service. No ads SDK, analytics, or crash reporting. Capacitor's standard INTERNET permission remains for the bundled local web view.)
- Is all user data encrypted in transit? Not applicable (no data leaves the device).
- Do you provide a way to request data deletion? Not applicable; uninstalling or clearing app storage deletes the locally saved game data.

## Content rating (IARC questionnaire) answers
Category: Game. Violence: **no** (rugby tackles are sport, not violence; answer "no" to fantasy/realistic violence questions, or "sports contact only" where asked). Sexual content, language, drugs, gambling: **no**. User interaction / chat, sharing location, personal info: **no**. Digital purchases: **no**. Expected result: Everyone / PEGI 3.

## Target audience
Choose **13 and over** (or 16+). Including under-13s puts the app under Google's Families policy, which has extra requirements; the game collects nothing, so it would likely pass, but 13+ keeps version 1 simple. Can be widened later.

## Team identities and branding (2026-12-02, from Rocky's release brief)
See `COMPLIANCE.md` for the audit and what is left to check. In short: every club is now its city or region (Dunedin, Christchurch, Dublin...) in its regional colours, competitions are the Southern Championship, Northern Championship and World Championship, nations are plain country names in traditional colours, and every player is fictional. This applies in every build (the dev server too), replacing last night's release-only names. Team identity lives in `src/data/identities.ts`, one entry per permanent team ID, so licensed identities can be dropped in later without breaking saves. The disclaimer is on the About screen (title screen, About) and at the end of the full description above.

## Decisions for review
- **Set plays are removed from the game** (Rocky's brief): no Training Ground, no Set plays button, no SET PLAY choice at a lineout. The code is kept; `SET_PLAYS_ENABLED` in `src/plays.ts` brings it back. (`FREE_PLAYS` is still true for when it returns.)
- **Pause button** at the top-left of the scoreboard in every match: Resume and a sound switch.
- **Android back button:** never leaves a match by accident; in menus it goes back to the career's home screen, then the title; at the title it closes the app. **Switching away pauses the game** and silences it.
- **Release signing** reads `android/keystore.properties` if it exists; without it the release build is unsigned. Package ID and signing setup unchanged.
- **Current launch gates:** signed Android App Bundle, real handset playtest, verified public privacy-policy URL and Play Console listings/testing. Use the existing verified developer account and do not replace an existing upload key.
