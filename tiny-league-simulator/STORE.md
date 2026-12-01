# Tiny League Simulator: getting it onto Google Play

(The same steps as Tiny Rugby Simulator, which has its own copy of this file. The two are separate apps with separate IDs, upload keys and store listings, though one Play developer account covers both.)

Prepared overnight on 2026-12-02 while Rocky slept. Everything that could be done without him is done; the
steps that need him (accounts, installing Android Studio, the upload key, the uploads themselves) are
listed in order below. Decisions taken on his behalf are at the end, for review.

## Where things are
| What | Where |
|---|---|
| App ID (permanent after first upload) | `tinyleaguesimulator.game` |
| App name on the phone | Tiny League (launcher) / Tiny League Simulator |
| Version | versionName 1.0, versionCode 1 (`android/app/build.gradle`); bump versionCode for every upload |
| 512 x 512 icon | `store/icon-512.png` |
| Feature graphic 1024 x 500 | `store/feature-graphic.png` |
| Phone screenshots (1920 x 1080) | `store/screenshots/` (8). Regenerate: `STORE=1 TRS_SAFE=1 npx vitest run tests/store.test.ts` |
| Privacy policy | `store/privacy-policy.html` (needs a public web address: see step 4) |
| Listing text, data safety, content rating answers | below |

## What Rocky needs to do, in order
1. **Google Play developer account** (play.google.com/console, one-off US$25, ID check takes a few days). Choose a personal account. Its public "developer name" and contact email appear on the store page.
2. **Install Android Studio** on a computer allowed to download it (developer.android.com/studio). On the Harrows PC the network inspects secure traffic, so Java and Gradle downloads fail certificate checks; that is for IT or a home computer, and was deliberately not worked around overnight.
3. **Make the upload key**, once, and keep it safe for ever (a lost key means asking Google to reset it). In Android Studio: Build > Generate Signed App Bundle > Create new. Or with the JDK that comes with it:
   `keytool -genkeypair -v -keystore tiny-league-upload.jks -alias upload -keyalg RSA -keysize 2048 -validity 10000`
   Then create `android/keystore.properties` (it is gitignored; never commit it):
   ```
   storeFile=C:/path/to/tiny-league-upload.jks
   storePassword=...
   keyAlias=upload
   keyPassword=...
   ```
   Back up the .jks file and the passwords somewhere other than this PC (a password manager).
4. **Put the privacy policy online.** Easiest: in the GitHub repo TheRock1801/Games, Settings > Pages > "Deploy from a branch", branch main, folder / (root). The policy is then at
   `https://therock1801.github.io/Games/tiny-league-simulator/store/privacy-policy.html`
   (Note: the repo is private; GitHub Pages on a private repo needs a paid GitHub plan. If that is a problem, any free static host works, or paste the policy into a Google Doc set to "anyone with the link".)
5. **Build the release:** `npm run android` (builds the game and copies it in), then in Android Studio open the `android` folder (`npm run android:open`) and Build > Generate Signed App Bundle > release. The .aab file is what gets uploaded. Try it on a phone first: Run with the phone plugged in (USB debugging on).
6. **In Play Console:** create the app (name "Tiny League Simulator", game, free), fill in the store listing from below, upload the images, do the content rating and data safety forms with the answers below, set the privacy policy address, target audience 13+.
7. **Closed testing first (required for new personal accounts):** at least 12 testers opted in for 14 days in a row before Google allows a production release. Upload the .aab to a closed testing track and invite 12+ people by email (friends, family, the office). After the 14 days, apply for production access.

## Store listing text
**App name** (30 max): Tiny League Simulator

**Short description** (80 max): Retro pixel rugby league: six tackles, two thumbs, one premiership to win.

**Full description:**
> Tiny League Simulator is pocket-sized rugby league with real tactics.
>
> Left thumb runs. Right thumb passes and kicks: pull back and let go, and the ball goes exactly where the dotted line shows. Six tackles to make something happen: shift it wide, put a big man through a gap, or put up a bomb on the last and chase it.
>
> • Take charge of a club for a full season and finals, or lead a nation through a 16-team international cup
> • Every set played on the pitch: play-the-balls, kick-offs, scrums, 40/20s, field goals and counter-attacks
> • Design your own set plays on the training ground, then call them in a match
> • Sign players on the open market, train your squad and build up your club's facilities
> • Wind, tired legs and goal-line defence to deal with
> • Plays offline. No adverts, no accounts, no data collected
>
> Built for phones in landscape with two thumbs.

**Category:** Game > Sports. **Tags:** rugby league, sports, retro, pixel, career. **Price:** free.

## Data safety form answers
- Does the app collect or share any of the required user data types? **No.**
- (Saved games stay on the device in the app's own storage; nothing is sent anywhere. No ads SDK, no analytics, no crash reporting, no network use.)
- Is all user data encrypted in transit? Not applicable (no data leaves the device).
- Do you provide a way to request data deletion? Not applicable; uninstalling deletes everything.

## Content rating (IARC questionnaire) answers
Category: Game. Violence: **no** (rugby tackles are sport, not violence; answer "no" to fantasy/realistic violence questions, or "sports contact only" where asked). Sexual content, language, drugs, gambling: **no**. User interaction / chat, sharing location, personal info: **no**. Digital purchases: **no**. Expected result: Everyone / PEGI 3.

## Target audience
Choose **13 and over** (or 16+). Including under-13s puts the app under Google's Families policy, which has extra requirements; the game collects nothing, so it would likely pass, but 13+ keeps version 1 simple. Can be widened later.

## Decisions taken overnight (2026-12-02), for review
- **Release builds use original names.** On the dev server (what Rocky plays on the phone) nothing changes: real clubs, competitions and World Cup players. In a release build (`npm run build`, the Android app) clubs and competitions get invented names (`src/data/safe-names.ts`: Brisbane River, Penrith Mountains, Southern Premiership, International Cup...) and real players' names are not used (squads get generated names). Countries keep their names. Reason: Play removes apps using trademarks or real people's names without permission. Any names published from the character studio still go into release builds, so do not publish real names there for a store build.
- **All set plays are free in version 1.** Plays 2-5 were planned as a purchase, but there is no payment code, so a release build would have locked them for ever. Selling them later needs Google Play Billing (`FREE_PLAYS` in `src/plays.ts`).
- **Android back button:** never leaves a match by accident; in menus it goes back to the career's home screen, then the title; at the title it closes the app. **Switching away pauses the game** and silences it.
- **Release signing** reads `android/keystore.properties` if it exists; without it the release build is unsigned.
- **Not done:** compiling the app (needs Android Studio, see step 2); hosting the privacy policy (step 4); the developer account, upload key and uploads (only Rocky can).
