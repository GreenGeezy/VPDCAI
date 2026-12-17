# VPD Calculator AI

An iPhone app for indoor growers. Type in temperature and humidity and see:
- your leaf VPD and the target zone for your stage;
- the exact humidity or temperature that gets you into the zone;
- your history, every tent, your week in zone;
- optional AI insights that explain what changed, using only your own numbers.

Free: the calculator, the exact fix and the VPD map. Pro ($3.99/week or $29.99/year, each with a 3-day free trial) adds AI insights, week in zone, every tent and the full grow log with CSV export.

**Launching it?** Start with [docs/HANDOFF.md](docs/HANDOFF.md) and [docs/GEMINI-PROMPT.md](docs/GEMINI-PROMPT.md).

## Stack

| Part | Where | Notes |
| --- | --- | --- |
| App | `artifact/index.html` | One file of HTML, CSS and JS. Light theme, haptics, works offline. Readings stay on the device. |
| Native shell | `ios/`, `android/`, `app/native.js`, `capacitor.config.json` | Capacitor 8, Swift Package Manager. iPhone first; Android is not tested yet. |
| Subscriptions | RevenueCat + App Store | Entitlement `vpd_pro`, weekly and annual packages. The server re-checks Pro with RevenueCat. |
| AI backend | `convex/` | Convex HTTP actions call OpenRouter (Claude Haiku 5.5, GPT-6 Luna fallback), zero data retention only. Weekly limit, monthly budget cap, alerts, kill switch. |
| CI | `codemagic.yaml` | Tests and an unsigned simulator build on every push; signed TestFlight build on demand. |
| Policy pages | `site/` | Privacy policy, support and landing page for any static host. |

## Develop

Requires Node 22.18 or newer.

```
npm ci
npm test                 # 32 tests: AI contract, server flow, release build
npm run serve            # prototype at http://127.0.0.1:5179 (#welcome, #paywall)
```

The prototype is always in preview mode: purchases and AI are simulated and say so. The store app is built from the same file:

```
npm run build            # www/ in release mode; reads CONVEX_SITE_URL, REVENUECAT_IOS_KEY, PRIVACY_URL, SUPPORT_URL, APP_STORE_ID
npx cap sync ios         # copy into the iOS project
```

To test a release build in a browser without real services, run `node tools/mock-ai.mjs 5181` and build with `CONVEX_SITE_URL=http://127.0.0.1:5181`.

Backend: `npm run convex:dev` (first run generates `convex/_generated/`, commit it), then `npm run typecheck`. Secrets (`OPENROUTER_API_KEY`, `REVENUECAT_SECRET_KEY`) go only in the Convex dashboard. Never in this repository or the app.

## Tools

- `tools/build-www.mjs`: release bundle with config injection, strict CSP and the native bridge.
- `tools/ai-eval.mjs`: score OpenRouter models on labelled synthetic cases (`npm run ai:eval`).
- `tools/mock-ai.mjs`: fake AI endpoint with switchable failure modes.
- `tools/make-icon.mjs`: renders the app icon and launch screen.
- `tools/render-frames.sh` and `artifact/screens/`: prototype store frames. Use them as a layout reference only; the store needs real device captures.

## Privacy in one line

Readings never leave the phone except as a handful of numbers for an AI insight the user asked for. Those go to zero-retention providers, and the server keeps only a hashed anonymous ID, timing and cost, for 35 days.
