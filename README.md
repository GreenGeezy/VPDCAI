# VPD Calculator AI

Interactive prototype of VPD Calculator AI, a vapor pressure deficit app for indoor growers.

- `artifact/index.html` is the whole prototype in one file: no build step, no network calls, no API keys.
- `artifact/screens/` holds the store frames (1320 x 2868) rendered from the prototype, and `frame.html`, the wrapper that draws them.
- `tools/serve.mjs` is a small local preview server; `tools/render-frames.sh` renders the frames with headless Chrome.

## Run it

```
node tools/serve.mjs artifact 5179
```

Then open http://127.0.0.1:5179. Add `#welcome` to replay onboarding or `#paywall` to open the paywall.

## What is simulated

AI explanations, purchases, haptics on unsupported browsers and trial reminders are previews. Nothing is charged and no model is called. The store frames are prototype renders; replace them with real device captures before submitting.
