# VPD Calculator AI: launch handoff

This document hands the first App Store release of VPD Calculator AI to the next agent. It states goals, facts and constraints, and leaves the how to you. Read it with the repository (`GreenGeezy/VPDCAI`, branch `main`).

## 1. Mission

Ship version 1.0 of **VPD Calculator AI** for iPhone, get it approved on the first review, and start earning subscription revenue as soon as possible, with no broken flows and no surprise costs.

**Done means:**
- The app is live on the App Store, iPhone only, with both subscriptions approved and purchasable.
- AI insights work in production through the Convex backend, capped at $3.50 a month.
- The listing (screenshots, text, privacy labels, age rating) is complete, accurate and converts.
- Every check in section 6 passes on a real iPhone running the TestFlight build.

## 2. Ground rules (do not break these)

1. **Secrets stay server-side.** `OPENROUTER_API_KEY` and `REVENUECAT_SECRET_KEY` live only in the Convex environment. Never in Git, the app bundle, Codemagic, chat transcripts, screenshots or analytics. The only key that ships in the app is RevenueCat's *public* Apple SDK key (`appl_...`).
2. **Only this product.** Do not touch other apps, accounts or projects (for example the founder's other Supabase project, "MasterGrowbot AI"). No purchases beyond what the founder approves.
3. **Honest claims only.** Advertise only features that work in the build you submit. The app never measures anything itself: the grower types readings in. Never say "sensor", "monitor" or "automatic".
4. **Privacy as promised.** Readings stay on the phone. AI requests send numbers only, to zero-retention providers with safety retention off. `site/privacy.html` describes exactly this: keep it true.
5. **Apple's rules.** One subscription group, prices from the store (never hard-coded in copy), full terms shown before purchase, Apple's own rating prompt only (no custom review dialogs, surveys, star pickers or incentives).
6. **Ask the founder** before anything irreversible or public that this document doesn't already cover.

## 3. What is already built

| Area | State |
| --- | --- |
| App (`artifact/index.html`) | Single-file app: leaf VPD calculator, exact humidity fix, VPD map, history, rooms, insights, onboarding, paywall, reminders, CSV export, rating timing. 20 built-in tests pass. Works offline. |
| Native shell (`ios/`, `app/native.js`) | Capacitor 8.7.1, Swift Package Manager, iPhone only, portrait, iOS 15+. Plugins: RevenueCat, haptics, preferences, local notifications, browser, filesystem, share, Apple rating prompt. Real icon and launch screen. |
| Store build (`tools/build-www.mjs`) | `npm run build` writes `www/` in release mode: no Preview labels, no QA screen, strict CSP, real purchases, real AI endpoint. Config comes from environment variables (section 8). |
| Backend (`convex/`) | `POST /ai/insight` and `POST /ai/report`. Validates input, checks Pro with RevenueCat, enforces 8 insights per user per rolling 7 days, a global hourly limit, an atomic monthly budget with alerts at $2 and $3, a kill switch, and hourly cleanup. |
| AI contract (`convex/lib/insight.ts`) | The model only picks fact IDs and labels from fixed lists; the app writes the sentence from the grower's own numbers. Invented IDs and false "in zone" claims are rejected or corrected on the server and again in the app. |
| Policy site (`site/`) | `index.html`, `privacy.html`, `support.html`, with placeholders `{{DEVELOPER_NAME}}`, `{{SUPPORT_EMAIL}}`, `{{EFFECTIVE_DATE}}`, `{{APP_STORE_URL}}`. |
| CI (`codemagic.yaml`) | `ios-check` (tests plus unsigned simulator build) and `ios-release` (signed build to TestFlight). |
| Tests | `npm test`: 32 tests across the AI contract, the full server flow against an in-memory database, and the release build (including a secret scan). |

**Pricing (final, from the founder):** Pro Weekly $3.99 and Pro Yearly $29.99 (US), both auto-renewing, both with a 3-day free trial for eligible new subscribers, in one subscription group. Free forever: the calculator, the exact fix and the VPD map. Pro: AI insights (8 per 7 days), week in zone, every tent, full grow log with CSV.

## 4. Workstreams

They are listed in dependency order. Each has a goal and the facts you need.

### A. Backend on Convex
**Goal:** a production Convex deployment serving `convex/`, with its HTTP URL (`https://<deployment>.convex.site`) known.
- Use the founder's existing Convex account if its free plan allows another project (free plan limits are per team; the founder's notes ask for a separate free project). If it doesn't, create a new free Convex account, or tell the founder before choosing another free backend.
- The first `npx convex dev` (or deploy) generates `convex/_generated/`. Commit it. Then `npm run typecheck` should pass.
- Environment variables (Convex dashboard > Settings > Environment variables):
  - Required: `OPENROUTER_API_KEY`, `REVENUECAT_SECRET_KEY` (a RevenueCat **v1** secret key, `sk_...`; the server calls `GET /v1/subscribers/{id}`), and `AI_ENABLED=true` set **last**, once everything else works.
  - Optional, with safe defaults: `OPENROUTER_MODELS`, `AI_MONTHLY_CAP_USD` (3.5), `AI_ALERT_USD` ("2,3"), `ALERT_WEBHOOK_URL` (gets a JSON POST when spend crosses an alert), `AI_WEEKLY_LIMIT` (8), `PRO_ENTITLEMENT` (vpd_pro), plus per-call ceilings listed in `convex/lib/insight.ts` (`readSettings`).
- Kill switch: set `AI_ENABLED` to anything but `true`. The app falls back to its local summary instantly.
- Spend check: run `ai:monthSummary` from the Convex dashboard's Functions tab.

### B. OpenRouter and the AI model
**Goal:** AI insights that are accurate, private and nearly free.
- Create a **dedicated** OpenRouter key for this app with a **$4 monthly limit that resets**, and no auto top-up. In the account's privacy settings, keep training on prompts off and prefer zero-data-retention endpoints. The server also enforces ZDR on every request.
- **Model decision (December 2026):** primary `anthropic/claude-haiku-5.5`, pinned to Amazon Bedrock and Google Vertex; fallback `openai/gpt-6-luna`, pinned to Azure. Why:
  - Highest intelligence of the small models and the lowest hallucination rate.
  - $0.10 / $0.50 per million tokens, about $0.12 per 1,000 insights.
  - Its zero-retention endpoints have provider safety retention off.
  - Gemini Flash was evaluated and rejected: every zero-retention Gemini endpoint keeps prompts for safety review, which breaks the privacy promise. It also costs about 8x more per insight.
  - The full rationale is in the comment above `KNOWN` in `convex/lib/insight.ts`.
- Before changing models, run `OPENROUTER_API_KEY=... npm run ai:eval`. It scores candidates on 12 labelled synthetic cases (validity, accuracy, latency, real cost) and stops at $0.25. Any model you adopt must have zero-retention endpoints with safety retention off. Pin those providers in `KNOWN`.

### C. Subscriptions: App Store Connect and RevenueCat
**Goal:** both plans purchasable with a 3-day trial, restorable, and verified server-side.
- App Store Connect already has the app record "VPD Calculator AI" (bundle ID `com.mastergrowbot.vpdcalculatorai`). Make sure the **Paid Apps agreement, tax and banking are active**: without them, purchases fail in review.
- Create one subscription group (for example "VPD Calculator AI Pro") with two products: weekly ($3.99) and yearly ($29.99). Each gets a 3-day free introductory offer for new subscribers, localized display names and descriptions, and the review screenshot Apple asks for (the paywall).
- **Prices.** Let Apple derive other storefronts from the US price unless the founder says otherwise. The app reads localized prices from the store.
- **RevenueCat setup:**
  - Create a project and an iOS app for the bundle ID, connected to App Store Connect (In-App Purchase key, plus the App Store Connect API key for product import).
  - Import both products. Create the entitlement **`vpd_pro`** and attach both products.
  - Make a default offering with the standard **Weekly** and **Annual** packages. The app picks packages by type, so product IDs are your choice.
- Keys: the public Apple SDK key becomes `REVENUECAT_IOS_KEY` in Codemagic. A v1 secret key goes into Convex only.
- The first subscriptions must be submitted **together with the app version** (version page > In-App Purchases and Subscriptions).

### D. Policy and support pages
**Goal:** public, permanent URLs for Privacy Policy, Support and (optionally) Marketing.
- Host `site/` on any free static host (for example Cloudflare Pages, Netlify or GitHub Pages). `site/_headers` carries security headers for hosts that read it.
- Fill in the placeholders. The support address must be one the founder monitors. Check that the privacy page still matches what the app does.
- Terms of Use: the app links to Apple's standard EULA. Keep the EULA field as Apple's standard license, or add a custom one, but then update `TERMS_URL`.

### E. Builds: Codemagic to TestFlight
**Goal:** a signed build from `main` in TestFlight.
- Connect the repository in Codemagic. Add an App Store Connect API key integration and put its name in `codemagic.yaml` (`REPLACE_WITH_APP_STORE_CONNECT_INTEGRATION_NAME`).
- Set up App Store distribution signing for the bundle ID; Codemagic can create the certificate and profile through the integration.
- Create the environment variable group **`vpd_release`**:
  - `CONVEX_SITE_URL`, `REVENUECAT_IOS_KEY`, `PRIVACY_URL`, `SUPPORT_URL` and `APP_STORE_ID` (the numeric Apple ID of the app).
  - Optionally `TERMS_URL`.
  - The workflow sets `REQUIRE_RELEASE_CONFIG=1`, so a build missing any of them fails instead of shipping broken.
- `ios-check` runs on every push. Run `ios-release` manually; it bumps the build number past the latest one in App Store Connect and uploads to TestFlight.

### F. Store listing
**Goal:** a product page that converts and passes review on the first try.
- **Screenshots** for the 6.9-inch iPhone size, from **real captures of the release build** on an iPhone (TestFlight). iPhone only, so no iPad set.
  - Lead with the outcome: the dial plus the exact humidity fix. Then: why it changed (AI insight), week in zone, every tent, the VPD map, and the free tools.
  - Short benefit captions. `artifact/screens/` holds prototype renders and a captioned frame (`frame.html`) to reuse as a layout reference; replace the inner image with real captures.
- **Text.** Name "VPD Calculator AI". A subtitle that states the benefit. Description, keywords and promotional text aimed at indoor growers: grow tents, grow rooms, greenhouses, hydroponics, houseplants.
  - Keep cannabis and drug terms out of all metadata and images.
  - The description must spell out subscription terms: names, prices, durations, the trial, auto-renewal, how to cancel, and links to Terms of Use and the Privacy Policy.
- **App Privacy labels** must match `site/privacy.html` and `ios/App/App/PrivacyInfo.xcprivacy`. The manifest currently declares User ID and Purchase History, both for app functionality, not linked and not used for tracking. Use Apple's definitions to decide whether the numbers sent for an AI insight (processed, never stored) need a label; when in doubt, disclose.
- **Age rating:** answer the questionnaire honestly for the app as built (no user-generated content, no open-ended chat).
- **Category:** Utilities or Productivity, whichever fits the competition better. Lifestyle is the alternative.
- **App Review notes.** No account or login. Pro is a sandbox purchase.
  - To see AI: buy Pro, add two readings (or use the example), open Insights, tap Explain with AI, accept the consent.
  - The AI only picks which of the grower's numbers to highlight; every number shown comes from their readings.
  - Optional AI, consent first, withdrawable in Settings.

### G. Submit and respond
**Goal:** approval, then release.
- Submit the version with both subscriptions attached. Use manual release if the founder wants to time the launch, otherwise automatic.
- If review raises an issue, fix the cause (in code or metadata), reply in Resolution Center, and resubmit quickly. Common causes: subscription terms not visible enough, restore missing, metadata promising features that don't exist, privacy label mismatches, a broken link.

## 5. Revenue levers (after approval, in rough priority)

1. Product page optimization in App Store Connect: A/B test the first screenshot and the subtitle.
2. Apple Search Ads Basic or Advanced on exact-intent keywords ("vpd calculator", "grow room humidity"), with a small daily cap. Scale what pays back within the trial window.
3. Keep yearly as the highlighted default. Watch trial-to-paid by plan in RevenueCat; consider a win-back or promotional offer for lapsed subscribers once there is data.
4. Ratings: the app requests Apple's prompt only after real use (3 use days, 2 comparisons, at an idle moment). Answer reviews in App Store Connect.
5. Custom product pages for distinct audiences (tents, greenhouses, hydroponics), each with its own screenshots and Search Ads ad group.
6. Android (Google Play) later: `android/` exists, but its icons are still Capacitor defaults and it has not been tested.

## 6. Acceptance checks on a real iPhone (TestFlight)

- First launch: onboarding works for every stage, including "Not growing yet". The paywall shows localized prices, "Start 3-day free trial" only when eligible, and full terms, links and Restore. "Continue with free" works.
- Sandbox purchase of each plan. Pro unlocks immediately. A trial-ending reminder is scheduled only if notifications are allowed. Restore works after reinstall. Manage opens Apple's subscription page.
- AI: consent sheet, a real insight with citations, the "of 8" counter. Report works. Airplane mode gives the local summary with no crash. `AI_ENABLED=false` gives the local summary too.
- Reminders fire. CSV export opens the share sheet. Haptics feel right. No "Preview" text anywhere. Light theme only. Dynamic Type and VoiceOver are usable.
- Convex dashboard: usage rows appear without readings; `ai:monthSummary` shows spend; nothing secret in logs.

## 7. Known limits and risks

- **Anonymous IDs.** RevenueCat anonymous IDs act like bearer tokens: someone who copies a subscriber's ID could spend that subscriber's 8 weekly insights. Global caps bound the cost. Add Apple App Attest in a later version.
- **Generated files.** `convex/_generated/` doesn't exist until the first Convex deploy. Tests don't need it; `npm run typecheck` does.
- **Rating prompt.** Apple may show it rarely, or never, in TestFlight. That is expected.
- **Prototype mode.** The Claude-hosted prototype (`artifact/index.html` served as is) is always in preview mode: nothing charged, no model called. Only `npm run build` output is the store app.

## 8. Reference

**Build-time variables** (Codemagic group `vpd_release`, read by `tools/build-www.mjs`): `CONVEX_SITE_URL`, `REVENUECAT_IOS_KEY`, `PRIVACY_URL`, `SUPPORT_URL`, `APP_STORE_ID`, optional `TERMS_URL`, `PRO_ENTITLEMENT`, `REVENUECAT_ANDROID_KEY`. `REQUIRE_RELEASE_CONFIG=1` makes missing values fatal.

**Commands**

| Command | What it does |
| --- | --- |
| `npm ci` then `npm test` | Install and run all 32 tests |
| `npm run build` | Release web bundle in `www/` |
| `npx cap sync ios` | Copy the bundle and plugins into the iOS project |
| `npm run serve` | Prototype at http://127.0.0.1:5179 (`#welcome`, `#paywall`) |
| `node tools/mock-ai.mjs 5181` | Fake AI endpoint for testing a release build in a browser |
| `npm run ai:eval` | Score OpenRouter models on the insight task |
| `node tools/make-icon.mjs` | Regenerate the app icon and launch screen |
| `npm run convex:dev` / `npm run convex:deploy` | Run or deploy the backend |

**Key files:** `app/native.js` (native bridge), `convex/http.ts` (endpoints), `convex/ai.ts` (limits, budget, cleanup), `convex/lib/insight.ts` (AI contract, model choice, settings), `ios/App/App/Info.plist`, `ios/App/App/PrivacyInfo.xcprivacy`, `docs/founder/AI-and-trials.md` (the founder's original product rules).
