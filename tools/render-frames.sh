#!/usr/bin/env bash
# Render the store frames (1320 x 2868, Apple 6.9" portrait) from the working prototype.
# 1. Start the local preview:  node tools/serve.mjs artifact 5179
# 2. Run from the project folder in Git Bash:  bash tools/render-frames.sh
# Needs Google Chrome. Uses a throwaway browser profile, never your own.
# Keep the GPU on: with --disable-gpu, headless Chrome leaves the tab bar half painted.
set -u
CHROME="${CHROME:-/c/Program Files/Google/Chrome/Application/chrome.exe}"
OUT="$(cd "$(dirname "$0")/.." && pwd -W 2>/dev/null || pwd)/artifact/screens"
PROF="$(mktemp -d)"
BASE="http://127.0.0.1:5179/screens/frame.html"
enc(){ node -e 'process.stdout.write(encodeURIComponent(process.argv[1]))' "$1"; }
shot(){ # file scene headline
  "$CHROME" --headless=new --hide-scrollbars --no-first-run --no-default-browser-check \
    --user-data-dir="$PROF" --force-device-scale-factor=3 --window-size=440,956 \
    --virtual-time-budget=5000 --screenshot="$OUT/$1" "$BASE?s=$2&h=$(enc "$3")" 2>/dev/null
  echo "$1 -> $?"
}
shot "01-vpd-dial.png"        shot-dial     "Know when you’re in zone"
shot "02-ai-comparison.png"   shot-ai       "AI explains what changed"
shot "03-humidity.png"        shot-humidity "What if humidity hits 65%?"
shot "04-weekly-history.png"  shot-week     "Your week at a glance"
shot "05-room-comparison.png" shot-rooms    "Compare your grow spaces"
shot "06-light-tool.png"      shot-light    "Built-in light calculator"
shot "07-welcome.png"         shot-welcome  "A plan for your stage"
shot "08-dial-it-in.png"      shot-zone     "The exact humidity to aim for"
shot "09-vpd-map.png"         shot-map      "Every temperature and humidity"
rm -rf "$PROF"
