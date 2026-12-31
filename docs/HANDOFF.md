# VPD Calculator AI: launch handoff for Gemini

**Repository:** https://github.com/GreenGeezy/VPDCAI (branch `main`)
**App:** VPD Calculator AI, iPhone only, bundle ID `com.mastergrowbot.vpdcalculatorai`. The App Store Connect app record already exists.
**Your tools:** Chrome DevTools in the founder's browser (GitHub, App Store Connect, Convex, OpenRouter, RevenueCat, Codemagic), plus a terminal if you have one. Everything below can be done from the browser.

## 1. Your mission

Take VPD Calculator AI from finished code to **approved and live on the App Store**, earning subscription revenue as fast as possible, with no errors and no surprise costs.

You own everything that is left:
- the logo and app icon;
- the backend (Convex) and the AI key (OpenRouter);
- subscriptions (RevenueCat and App Store Connect);
- builds (Codemagic and TestFlight);
- testing on an iPhone;
- screenshots;
- **every page in App Store Connect**, through Prepare for Submission;
- submission and any follow-up with App Review.

This document gives goals, facts and limits. How you do each step is up to you. If something here is out of date (a dashboard moved, a rule changed), trust what you see and adapt.

**The founder** gives you access, approves anything that costs money or is legally binding, and provides personal and business details (developer name, support email, tax, banking). Ask for these in one message, up front.

## 2. Rules you must not break

1. **Secrets stay secret.** The OpenRouter key and the RevenueCat secret key go only into Convex's environment variables. The Convex deploy key goes only into a secure Codemagic variable. Never put them in GitHub, the app, screenshots, documents or chat messages. The only key that ships inside the app is RevenueCat's public Apple key (`appl_...`).
2. **This product only.** Don't touch the founder's other apps, projects or accounts (for example the Supabase project "MasterGrowbot AI").
3. **Honest claims.** Advertise only what works in the build you submit. The app never measures anything: growers type in their readings. Never say "sensor", "monitor" or "automatic".
4. **Store-safe wording.** Keep cannabis, marijuana and drug words and imagery out of the name, icon, screenshots, description, keywords and promotional text. The audience is indoor growers: grow tents, grow rooms, greenhouses, hydroponics and houseplants.
5. **Apple's rules:**
   - Full subscription terms before purchase, prices from the store, Restore, Manage.
   - Apple's own rating prompt only. No custom review screens, surveys, star pickers or rewards for reviews.
6. **Privacy as promised.** Readings stay on the phone. AI requests send numbers only, to providers that keep no copy and have safety retention off. The privacy policy (`site/privacy.html`) and the App Privacy answers must say exactly what the app does.
7. **No surprise spending.** Ask the founder before paying for anything.

## 3. What is already built (and tested)

- **The app** (`artifact/index.html`):
  - leaf VPD calculator with stage targets and the exact humidity fix;
  - VPD map, history, multiple tents, week in zone, AI insights;
  - onboarding, including a "Not growing yet" path, and a high-converting paywall;
  - reminders, CSV export, light theme, haptics. Works offline.
- **The iOS shell** (`ios/`, `app/native.js`): Capacitor 8 with RevenueCat purchases, haptics, notifications, sharing and Apple's rating prompt. iPhone only, portrait, iOS 15+. The privacy manifest is in place.
- **The store build** (`npm run build`, run by Codemagic): turns the app into the store version. It reads its settings from Codemagic variables and refuses to build if one is missing.
- **The AI backend** (`convex/`):
  - checks that the user has Pro (via RevenueCat);
  - allows 8 insights per user per 7 days;
  - caps spend at $3.50 a month, with alerts at $2 and $3, and has an off switch;
  - deletes old usage records every hour.
  - The model only chooses from the grower's own facts; the app writes every number.
- **Pages** in `site/` (privacy policy, support, landing), with placeholders to fill in: `{{DEVELOPER_NAME}}`, `{{SUPPORT_EMAIL}}`, `{{EFFECTIVE_DATE}}`, `{{APP_STORE_URL}}`.
- **Codemagic** (`codemagic.yaml`): `convex-deploy` (deploys the backend), `ios-check` (tests plus a test build on every push) and `ios-release` (signed build to TestFlight).
- **Tests:** 32 automated tests (`npm test`) plus 20 built-in app tests all pass.
- **The current icon and launch screen are placeholders**, made from the app's dial mark. Replace them with your logo.

**Pricing (founder's final decision):** Pro Weekly $3.99 and Pro Yearly $29.99 (US), both auto-renewing, each with a 3-day free trial for eligible new subscribers, in one subscription group.
- Free forever: the calculator, the exact fix and the VPD map.
- Pro adds AI insights (8 per 7 days), week in zone, every tent, and the full grow log with CSV export.

## 4. Your tasks

They are listed in a workable order; run them in parallel where you can. Each has a goal and the facts you need.

### 4.1 Logo and app icon
**Goal:** a distinctive, premium logo that reads clearly at small sizes and signals "dial in your grow room", used as the app icon and on the launch screen.
- **App icon:** 1024 x 1024 PNG with no transparency and no rounded corners (iOS rounds them). Replace `ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png`. Keep the same file name.
- **Launch screen:** three identical 2732 x 2732 PNGs in `ios/App/App/Assets.xcassets/Splash.imageset/`. The background colour is set in `ios/App/App/Base.lproj/LaunchScreen.storyboard`.
- **Optional:** update the small in-app logo (`const LOGO=` in `artifact/index.html`) to match.
- **Palette:** the app uses deep pine green, lime and warm ivory. Stay consistent unless you have a better idea.
- No cannabis leaf.
- `tools/make-icon.mjs` shows how the placeholder was produced.

### 4.2 Backend: Convex
**Goal:** the backend deployed to production and its address known.
- **Account:** use the founder's existing Convex account if its free plan allows another project. Otherwise create a new free Convex account, or ask the founder before picking another free backend.
- **Deploy:**
  1. Create the project.
  2. Create a production deploy key and store it as `CONVEX_DEPLOY_KEY` in a secure Codemagic variable group named `convex_deploy`.
  3. Run the `convex-deploy` workflow. With a terminal, `npx convex deploy` works too.
- **Address:** the production HTTP address looks like `https://<name>.convex.site`. It becomes `CONVEX_SITE_URL` for the app build.
- **Environment variables** (Convex dashboard):
  - `OPENROUTER_API_KEY` and `REVENUECAT_SECRET_KEY`. The RevenueCat key must be a **v1 secret key** starting `sk_`, because the server calls RevenueCat's v1 subscriber endpoint.
  - Then `AI_ENABLED=true`, set **last**, once the rest works.
  - Optional, with safe defaults: `OPENROUTER_MODELS` (comma-separated, primary first), `AI_MONTHLY_CAP_USD` (3.5), `AI_ALERT_USD` ("2,3"), `ALERT_WEBHOOK_URL`, `AI_WEEKLY_LIMIT` (8).
- **Off switch:** set `AI_ENABLED` to anything other than `true`; the app falls back to its local summary.
- **Spend check:** run `ai:monthSummary` from the dashboard's Functions page.

### 4.3 AI: OpenRouter key and model
**Goal:** insights that are accurate, private and nearly free.
- **The key:** in the founder's OpenRouter account, create a key used only by this app.
  - Credit limit: $4 that resets monthly, with no auto top-up.
  - Account privacy settings: no training on prompts, zero-data-retention endpoints preferred.
  - Put the key in Convex only.
- **Choosing the model:** review the models in the founder's account and choose the best fit. The task is to read a few numbers and pick, from fixed lists, the facts and labels that matter. It needs accuracy and instruction-following, not world knowledge.
- **Hard requirement:** the model's providers must offer zero data retention **with safety retention off**.
- **Current default:**
  - `anthropic/claude-haiku-5.5` on Amazon Bedrock or Google Vertex, with `openai/gpt-6-luna` on Azure as fallback. About $0.12 per 1,000 insights.
  - Gemini Flash models were ruled out because their zero-retention endpoints keep safety retention, and they cost about 8x more.
  - The reasoning is in `convex/lib/insight.ts` (the comment above `KNOWN`).
- **Photo reading** uses its own models: `openai/gpt-6.1-terra` on Azure, with `anthropic/claude-haiku-5.5` as backup. About $2.35 per 1,000 photos, about 2 seconds each. Change them with `OPENROUTER_SCAN_MODELS`; the price ceilings are `AI_SCAN_MAX_PRICE_IN` (1.25) and `AI_SCAN_MAX_PRICE_OUT` (6). `AI_MONTHLY_CAP_USD` covers photos and insights together.
- **To change models:** set `OPENROUTER_MODELS`. Make sure the new model's providers are pinned in `KNOWN` the same way. With a terminal, `npm run ai:eval` scores models on 12 test cases for under $0.25.

### 4.4 Subscriptions: App Store Connect and RevenueCat
**Goal:** both plans purchasable with a 3-day free trial, restorable, and recognized by the backend.
- **Agreements:** in App Store Connect, the Paid Apps agreement, tax and banking must be active, or purchases fail in review.
- **Subscriptions:**
  - One subscription group with the weekly and yearly products.
  - Each needs a 3-day free introductory offer, localized names and descriptions, and a review screenshot of the paywall.
  - Let Apple set other countries' prices from the US price unless the founder says otherwise.
- **RevenueCat:**
  - Create a project and an iOS app for the bundle ID, connected to App Store Connect, with its in-app purchase key and API key.
  - Import both products and attach them to the entitlement **`vpd_pro`**.
  - Make a default offering with the standard **Weekly** and **Annual** packages. Product IDs are your choice: the app picks packages by type.
- **Keys:** the public Apple key becomes `REVENUECAT_IOS_KEY` in Codemagic. A v1 secret key goes into Convex only.
- **Submit together:** the first subscriptions must be submitted **with** version 1.0 (version page, In-App Purchases and Subscriptions section).

### 4.5 Privacy, support and landing pages
**Goal:** public, permanent URLs for the Privacy Policy, Support and Marketing pages.
- Host `site/` on a free static host (for example Cloudflare Pages, Netlify or GitHub Pages).
- Fill in the placeholders with the founder's details. The support email must be one the founder reads.
- Re-read the privacy page against the app before publishing it.
- Terms of Use: the app links to Apple's standard license agreement. Keep that unless the founder wants a custom one.

### 4.6 Builds: Codemagic to TestFlight
**Goal:** a signed build of `main` in TestFlight.
- **Setup:** connect the repository in Codemagic and add an App Store Connect API key integration. Put its name in `codemagic.yaml`, replacing `REPLACE_WITH_APP_STORE_CONNECT_INTEGRATION_NAME`; you can edit the file in GitHub's web editor. Set up App Store distribution signing for the bundle ID.
- **Variable group `vpd_release`:**
  - `CONVEX_SITE_URL`
  - `REVENUECAT_IOS_KEY`
  - `PRIVACY_URL`
  - `SUPPORT_URL`
  - `APP_STORE_ID`: the app's numeric Apple ID, from App Information.
  - Optional: `TERMS_URL`.
- **Build:** run `ios-release`. It tests, builds, numbers the build and uploads it to TestFlight.

### 4.7 Test on a real iPhone (TestFlight)
**Goal:** proof that everything a reviewer or customer touches works.
- **Onboarding and paywall:** onboarding works for each stage, including "Not growing yet". The paywall shows local prices, "Start 3-day free trial" only when eligible, full terms, Restore and Manage. "Continue with free" works.
- **Purchases:** a sandbox purchase of each plan unlocks Pro immediately. Restore works after reinstalling.
- **AI:** consent first, then a real insight with an "of 8" counter. Report works. With no internet, or with AI switched off, the app shows a local summary and doesn't crash.
- **Everything else:** reminders, CSV export and haptics work. No "Preview" text anywhere. Large text and VoiceOver are usable.
- **Fixes:** fix whatever fails and commit to `main`. `npm test` must keep passing.

### 4.8 Screenshots
**Goal:** a set of 6.9-inch iPhone screenshots that sells the app in the first two images and passes review.
- Capture real screens of the TestFlight build. Add short benefit captions in a clean frame. Apple allows up to 10; iPhone only, so no iPad set.
- **Lead with the outcome:** the dial plus the exact humidity fix. Then: why it changed (AI), week in zone, every tent side by side, the VPD map, and the free tools.
- **Reference only:** `artifact/screens/` has prototype layouts and a captioned frame (`frame.html`).

### 4.9 Every App Store Connect page, through Prepare for Submission
**Goal:** every section complete, accurate and persuasive, with nothing App Store Connect flags as missing.
- **App Information:**
  - Name "VPD Calculator AI" and a benefit-led subtitle.
  - Category: Utilities, Productivity or Lifestyle; pick by competition.
  - Content rights, age rating (answer honestly: no user content, no open chat), Privacy Policy URL, license agreement.
- **Pricing and Availability:** a free app with subscriptions; countries are the founder's choice (default: all).
- **App Privacy:** answers that match the privacy policy and `ios/App/App/PrivacyInfo.xcprivacy`.
  - The manifest declares User ID and Purchase History, for app functionality, not linked to identity, not used for tracking.
  - Decide from Apple's definitions whether the numbers sent for an AI insight (used once, never stored) need a label. When in doubt, disclose.
- **Subscriptions:** as in 4.4.
- **Version 1.0, Prepare for Submission:**
  - Screenshots, promotional text, description, keywords, and support and marketing URLs.
  - Copyright, the TestFlight build, and the release method (ask the founder: automatic or manual).
  - The description must spell out the subscription terms: names, prices, lengths, the trial, auto-renewal, how to cancel, and links to Terms of Use and the Privacy Policy.
- **App Review information:**
  - No sign-in needed. Pro can be bought in the sandbox.
  - How to see AI: add two readings (or use the example), open Insights, tap **Explain with AI**, accept the consent.
  - Explain that the AI only chooses which of the grower's own numbers to highlight.
  - Add the founder's contact details.
- **Anything else** App Store Connect shows as incomplete (for example TestFlight test information or accessibility details). Complete it.

### 4.10 Submit and get approved
**Goal:** approval on the first review, then release.
- Submit version 1.0 with both subscriptions attached.
- If Apple raises an issue, fix the cause, reply in App Review, and resubmit the same day.
- Common causes: subscription terms not clear enough, broken links, metadata promising something the app doesn't do, privacy answers that don't match.

## 5. After approval: revenue, fast

Propose these to the founder with expected cost and payoff:
1. Product page tests in App Store Connect (first screenshot, subtitle).
2. Apple Search Ads on exact-intent searches ("vpd calculator", "grow room humidity") with a small daily cap. Scale only what pays back.
3. Keep Yearly as the highlighted default. Watch trial-to-paid in RevenueCat. Add win-back offers once there is data.
4. Answer reviews. The app asks for ratings only after real use, through Apple's prompt.
5. Custom product pages per audience (tents, greenhouses, hydroponics).
6. Android: own icons, Back button, Google Play wording and signing are in (branch `android`); see `codemagic.yaml` for `android-check` and `android-release`.

## 6. When you're done

Send the founder a summary covering:
- the App Store link, the product IDs and the RevenueCat offering;
- the Convex production address, and where every setting lives (never the secret values);
- what you tested and how;
- anything still open.

## 7. Reference

**Files:**
- `artifact/index.html`: the app.
- `app/native.js`: the bridge to iOS features.
- `convex/http.ts`: the endpoints.
- `convex/ai.ts`: limits, budget, cleanup.
- `convex/lib/insight.ts`: AI rules, model choice, settings.
- `ios/App/App/Info.plist` and `ios/App/App/PrivacyInfo.xcprivacy`.
- `site/`: public pages.
- `codemagic.yaml`: builds.
- `docs/founder/AI-and-trials.md`: the founder's original product rules.

**Commands** (if you have a terminal):

| Command | What it does |
| --- | --- |
| `npm ci` then `npm test` | Install and run all 32 tests |
| `npm run serve` | Preview the app at http://127.0.0.1:5179 (add `#welcome` or `#paywall`) |
| `npm run build` | Build the store version into `www/` |
| `npx cap sync ios` | Copy the build into the iOS project |
| `npm run convex:deploy` | Deploy the backend |
| `npm run ai:eval` | Score AI models |
| `node tools/make-icon.mjs` | Regenerate the placeholder icon |
