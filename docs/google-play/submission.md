# Google Play submission: VPD Calculator AI 1.1

Package `com.mastergrowbot.vpdcalculatorai`. Default language English (United States). Type: App. Free to download, with purchases inside.

## Store page
- Name, short and full description: `title.txt`, `short.txt`, `full.txt` in this folder.
- Pictures: `store-assets/google-play/` (icon 512, feature graphic 1024x500, eight phone pictures 1440x2560). The leaf background was made with AI, so set Google's AI label for the pictures that show it.
- Category: Tools (two of the three VPD rivals use it; the biggest, VPD Chart, uses Productivity). Contact: vpdcalculatorai@icloud.com, https://vpdcalculatorai.mastergrowbot.com
- Privacy policy: https://vpdcalculatorai.mastergrowbot.com/privacy

## Products (create after the first upload; the billing permission has to be in Play first)
| Product ID | Base plan | Type | Price | Trial |
|---|---|---|---|---|
| `vpd_pro_yearly` | `yearly` | Subscription, renews yearly | $29.99 | 3 days, new subscribers only |
| `vpd_pro_weekly` | `weekly` | Subscription, renews weekly | $3.99 | 3 days, new subscribers only |
| `vpd_pro_lifetime` | | One-time product | $49.99 | none |

RevenueCat (project 6e7b3c8c) already has all three under the Play Store app, attached to `vpd_pro` and to the `default` offering.

## App content answers
- Ads: no. News app: no. Government app: no. Financial features: none. Health features: none. Advertising ID: not used.
- App access: all of the app is behind Pro, so reviewers get a review pass. Steps: finish or skip the welcome, tap the plans title seven times, type the pass, tap Open. The pass itself is never written in this public repository.
- Target audience: 18 and over. Not made for children.
- Content rating questionnaire: utility app, no violence, sexual content, language, controlled substances, gambling, user-to-user contact or location sharing.
- Data safety, matching `site/privacy.html` and `ios/App/App/PrivacyInfo.xcprivacy`:
  - Purchase history: collected, for app functionality, required (RevenueCat).
  - User IDs: collected, a random anonymous ID, for app functionality, required (RevenueCat; our server keeps only a scrambled form, 35 days).
  - Other user-generated content: the few numbers sent for an AI insight. Collected, processed only in the moment, optional, for app functionality.
  - Photos: the one thermometer photo the grower takes. Collected, processed only in the moment (never stored or logged), optional, for app functionality.
  - App activity, other actions: which highlights the AI chose, and report reasons. Collected, optional, for app functionality.
  - Shared: none beyond service providers. Sold: no. Encrypted in transit: yes. Deletion on request: by email.
- Camera: the photo is taken in the phone's own camera app, so the app asks for no camera or photo permission. No permissions form is needed.
- AI-generated content: the photo reader returns two numbers the grower confirms. For insights the AI only picks from the app's own facts; every insight has a Report button inside the app.

## Order
1. Build `android-release` on Codemagic (RevenueCat's public Google key is set in `codemagic.yaml`).
2. Create the app, upload to internal testing, create the products, check a purchase.
3. App content, store page, countries, production release, send for review.
4. Once live: Google Play button on the websites, next to the App Store one.

## State on 2026-12-31
- Version 9 (1.1) is LIVE since 2026-12-31. Version 10 (1.1) with `launchMode="singleTop"` was sent for review the same day. Managed publishing is off, so approval puts it live.
- To do by February 2027: turn on R8 code shrinking (Play Console: "DEX code optimisation is below our threshold").
- Every store picture and the icon are marked as made with AI, because all of them show AI-made artwork.
- Age rating answers: all other app types; online content yes (AI results come from our server); digital goods yes; everything else no. The Convex backend and `site/` are live with the new photo reader; deploy them together again if the number of models changes.
