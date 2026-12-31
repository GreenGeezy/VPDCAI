import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
const execFileAsync = promisify(execFile);

const ROOT = process.cwd();
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const OUT_DIR = path.join(ROOT, 'store-assets', 'final');
fs.mkdirSync(OUT_DIR, { recursive: true });

// Remove legacy single paywall screenshot to avoid confusion
const legacyPaywall = path.join(OUT_DIR, 'paywall-review.png');
if (fs.existsSync(legacyPaywall)) fs.unlinkSync(legacyPaywall);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
};

// High-converting App Store Screenshots (1206 x 2622 — iPhone Dynamic Island medium display)
// Zero verbose subtext: punchy 2-line display typography + floating real-data glassmorphic callouts
const SHOTS = [
  {
    file: '01-leaf-vpd-exact-fix.png',
    bg: '/bg/bg-hero-v3.jpg',
    scene: 'shot-dial',
    pill: 'INDOOR GROW CLIMATE',
    line1: 'Dial In VPD.',
    line2: 'Fix Humidity.',
    scrollY: 0,
    badges: [
      { pos: 'top-right', dot: true, top: '1.24 kPa', bottom: 'In Flower Zone' },
      { pos: 'mid-left', dot: false, top: '44–56% RH', bottom: 'Exact Target' },
    ],
  },
  {
    file: '02-ai-insights.png',
    bg: '/bg/bg-editorial.jpg',
    scene: 'shot-ai',
    pill: 'ZERO-RETENTION AI',
    line1: 'AI Explains',
    line2: 'What Changed.',
    scrollY: 0,
    keepTop: true,
    badges: [
      { pos: 'top-right', dot: true, top: 'RH +10 pts', bottom: 'VPD −0.32 kPa' },
    ],
  },
  {
    file: '03-exact-humidity-target.png',
    bg: '/bg/bg-hero-v3.jpg',
    scene: 'shot-lever',
    pill: 'ONE CLEAR MOVE',
    line1: 'Exact Target',
    line2: 'Humidity Fix.',
    scrollY: 560,
    badges: [
      { pos: 'top-right', dot: true, top: '63% RH', bottom: 'Target Humidity' },
    ],
  },
  {
    file: '04-compare-tents.png',
    bg: '/bg/bg-editorial.jpg',
    scene: 'shot-rooms',
    pill: 'EVERY GROW SPACE',
    line1: 'Every Tent',
    line2: 'Side by Side.',
    scrollY: 0,
    badges: [
      { pos: 'top-right', dot: true, top: 'All Stages', bottom: 'Seedlings · Veg · Flower' },
    ],
  },
  {
    file: '05-week-in-zone.png',
    bg: '/bg/bg-hero-v3.jpg',
    scene: 'shot-week',
    pill: 'HISTORY & CSV EXPORT',
    line1: 'Your Week',
    line2: 'In the Zone.',
    scrollY: 0,
    badges: [],
  },
  {
    file: '06-vpd-chart.png',
    bg: '/bg/bg-editorial.jpg',
    scene: 'shot-map',
    pill: 'INTERACTIVE CHART',
    line1: 'Live VPD',
    line2: 'Climate Map.',
    scrollY: 0,
    badges: [],
  },
  {
    file: '07-light-calculator.png',
    bg: '/bg/bg-hero-v3.jpg',
    scene: 'shot-light',
    pill: 'PPFD • DLI • LUX',
    line1: 'Built-In',
    line2: 'Light Tool.',
    scrollY: 0,
    badges: [],
  },
];

function phoneFrameHtml(id, scene, opts = {}) {
  const { width = 976, height = 2112, radius = 152, bezel = 25, keepTop = false, scrollY = 0 } = opts;
  const innerW = width - bezel * 2;
  const innerH = height - bezel * 2;
  const scale = innerW / 390;
  const iframeH = Math.ceil(innerH / scale);
  return `
    <div class="iphone-shell" style="width:${width}px;height:${height}px;border-radius:${radius}px;padding:${bezel}px;">
      <div class="iphone-screen" style="width:${innerW}px;height:${innerH}px;border-radius:${radius - bezel + 6}px;">
        <div class="status-bar" style="height:${Math.round(54 * scale)}px;padding:0 ${Math.round(28 * scale)}px;">
          <span class="sb-time" style="font-size:${Math.round(15 * scale)}px;">9:41</span>
          <div class="dynamic-island" style="width:${Math.round(118 * scale)}px;height:${Math.round(33 * scale)}px;border-radius:${Math.round(20 * scale)}px;"></div>
          <div class="sb-icons" style="gap:${Math.round(7 * scale)}px;">
            <svg width="${Math.round(17 * scale)}" height="${Math.round(12 * scale)}" viewBox="0 0 17 12" fill="currentColor"><rect x="0" y="7" width="3" height="5" rx="1"/><rect x="4.5" y="5" width="3" height="7" rx="1"/><rect x="9" y="2.5" width="3" height="9.5" rx="1"/><rect x="13.5" y="0" width="3" height="12" rx="1"/></svg>
            <svg width="${Math.round(24 * scale)}" height="${Math.round(12 * scale)}" viewBox="0 0 24 12" fill="none"><rect x="0.8" y="0.8" width="19.4" height="10.4" rx="2.8" stroke="currentColor" stroke-width="1.4"/><rect x="2.6" y="2.6" width="15.8" height="6.8" rx="1.4" fill="currentColor"/><path d="M21.8 4v4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>
          </div>
        </div>
        <div class="iframe-wrap" style="top:${Math.round(46 * scale)}px;height:${innerH - Math.round(46 * scale)}px;">
          <iframe id="${id}" src="/app/index.html#${scene}" data-scroll="${scrollY}" data-keeptop="${keepTop ? '1' : '0'}"
            style="width:390px;height:${iframeH}px;transform:scale(${scale});transform-origin:0 0;"></iframe>
        </div>
        <div class="home-indicator" style="width:${Math.round(134 * scale)}px;height:${Math.round(5 * scale)}px;bottom:${Math.round(8 * scale)}px;"></div>
      </div>
    </div>`;
}

const COMMON_CSS = `
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; overflow: hidden; background: #061A16;
    font-family: -apple-system, BlinkMacSystemFont, "SF Pro Display", "Segoe UI", system-ui, sans-serif;
    -webkit-font-smoothing: antialiased; color: #F7F6EE; }
  .bg-img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; z-index: 0; }
  .top-scrim { position: absolute; inset: 0; z-index: 1;
    background: linear-gradient(180deg, rgba(4,20,16,0.78) 0%, rgba(4,20,16,0.38) 26%, rgba(4,20,16,0.06) 54%, rgba(4,20,16,0.34) 100%); }
  .iphone-shell {
    position: relative;
    background: linear-gradient(155deg, #526A62 0%, #1F322C 20%, #0A1512 58%, #2E423B 88%, #637D73 100%);
    box-shadow:
      0 70px 150px rgba(0, 0, 0, 0.72),
      0 24px 54px rgba(0, 0, 0, 0.48),
      0 0 0 2.5px rgba(206, 239, 148, 0.28),
      inset 0 2px 4px rgba(255, 255, 255, 0.34);
    flex: none;
  }
  .iphone-screen {
    position: relative;
    overflow: hidden;
    background: #F7F6EE;
    box-shadow: inset 0 0 0 2px rgba(0,0,0,0.22);
  }
  .status-bar {
    position: absolute; top: 0; left: 0; right: 0; z-index: 10;
    display: flex; align-items: center; justify-content: space-between;
    background: #F7F6EE; color: #0B2520; font-weight: 650;
  }
  .dynamic-island {
    background: #080E0D;
    box-shadow: 0 2px 6px rgba(0,0,0,0.28);
  }
  .sb-icons { display: flex; align-items: center; color: #0B2520; }
  .iframe-wrap { position: absolute; left: 0; right: 0; overflow: hidden; }
  iframe { border: 0; display: block; }
  .home-indicator {
    position: absolute; left: 50%; transform: translateX(-50%); z-index: 10;
    border-radius: 999px; background: rgba(11, 37, 32, 0.35);
  }
  .pill {
    display: inline-flex; align-items: center; gap: 14px;
    padding: 13px 30px; border-radius: 999px;
    background: rgba(14, 48, 40, 0.62);
    border: 2px solid rgba(206, 239, 148, 0.48);
    color: #DDF7AA; font-size: 26px; font-weight: 750; letter-spacing: 0.12em;
    text-transform: uppercase; backdrop-filter: blur(16px);
    box-shadow: 0 12px 28px rgba(0,0,0,0.28);
  }
  .pill-dot { width: 12px; height: 12px; border-radius: 50%; background: #CEEF94; box-shadow: 0 0 18px #CEEF94; }
  .lime {
    background: linear-gradient(180deg, #E8FCA8 0%, #B8E970 100%);
    -webkit-background-clip: text;
    -webkit-text-fill-color: transparent;
    filter: drop-shadow(0 12px 26px rgba(0,0,0,0.45));
  }
  .kpi-ribbon {
    position: relative; z-index: 4; margin-top: 38px;
    display: inline-flex; align-items: center; justify-content: center; gap: 20px; flex-wrap: nowrap;
  }
  .float-badge {
    display: inline-flex; align-items: center; gap: 16px;
    padding: 18px 32px; border-radius: 999px;
    background: rgba(8, 30, 25, 0.84);
    border: 2.5px solid rgba(206, 239, 148, 0.56);
    backdrop-filter: blur(22px);
    box-shadow: 0 22px 52px rgba(0,0,0,0.52), 0 0 32px rgba(206,239,148,0.16), inset 0 1px 1px rgba(255,255,255,0.22);
  }
  .fb-dot {
    width: 16px; height: 16px; border-radius: 50%; flex: none;
    background: #CEEF94;
    box-shadow: 0 0 0 6px rgba(206,239,148,0.22), 0 0 18px #CEEF94;
  }
  .fb-copy { display: flex; align-items: baseline; gap: 14px; text-align: left; }
  .fb-top { font-size: 36px; font-weight: 850; letter-spacing: -0.02em; color: #FFFFFF; line-height: 1; }
  .fb-bot { font-size: 24px; font-weight: 700; letter-spacing: 0.05em; text-transform: uppercase; color: #CEEF94; line-height: 1; }
`;

const IFRAME_POLISH_JS = `
  <script>
    function polishIframe(ifr) {
      try {
        const doc = ifr.contentDocument;
        const win = ifr.contentWindow;
        if (!doc || !win) return;
        let st = doc.getElementById('aso-polish');
        if (!st) {
          st = doc.createElement('style');
          st.id = 'aso-polish';
          st.textContent = \`
            #exPill, .ex-pill, [data-example-pill], .sample-banner, .badge-ex, .note-ex, .banner.ex { display: none !important; }
            ::-webkit-scrollbar { display: none !important; }
          \`;
          doc.head.appendChild(st);
        }
        doc.querySelectorAll('p, div, span, button').forEach(el => {
          const t = (el.textContent || '').trim();
          if (el.children.length === 0) {
            if (t === 'Example readings, not yours.') el.textContent = '4x4 Main Tent · 77°F · 55% RH · Leaf 75.2°F';
            if (t === 'Example' || t === 'Example what-if') el.style.display = 'none';
            if (t === 'Example values') el.textContent = 'Reading comparison';
            if (t.includes('(example values)')) el.textContent = 'Compared from your baseline and current readings.';
          }
          if (t.startsWith('Example data.') && t.includes('Reset sample') && el.tagName === 'DIV') {
            el.style.display = 'none';
          }
        });
        const hmMine = doc.getElementById('hm-mine');
        const hmSample = doc.getElementById('hm-sample');
        if (hmMine && hmSample) { hmMine.setAttribute('aria-pressed', 'true'); hmSample.setAttribute('aria-pressed', 'false'); }
        doc.querySelectorAll('header button, header span, .topbar button, .topbar span').forEach(el => {
          if ((el.textContent || '').includes('Example')) el.style.display = 'none';
        });
        const sy = Number(ifr.dataset.scroll || 0);
        const keepTop = ifr.dataset.keeptop === '1';
        if (keepTop) {
          win.scrollTo(0, 0);
        } else if (sy > 0) {
          win.scrollTo(0, sy);
        }
      } catch (e) {}
    }
    document.querySelectorAll('iframe').forEach(ifr => {
      ifr.addEventListener('load', () => {
        setTimeout(() => polishIframe(ifr), 350);
        setTimeout(() => polishIframe(ifr), 850);
      });
    });
  </script>
`;

function renderBadges(badges = []) {
  if (!badges.length) return '';
  return `<div class="kpi-ribbon">${badges.map(b => `
    <div class="float-badge">
      ${b.dot ? '<span class="fb-dot"></span>' : ''}
      <div class="fb-copy">
        <span class="fb-top">${b.top}</span>
        <span class="fb-bot">${b.bottom}</span>
      </div>
    </div>
  `).join('')}</div>`;
}

function renderScreenshotHtml(shot) {
  const hasBadges = shot.badges && shot.badges.length > 0;
  return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><style>
  ${COMMON_CSS}
  body { width: 1206px; height: 2622px; position: relative; display: flex; flex-direction: column; align-items: center; }
  .copy {
    position: relative; z-index: 3; width: 100%; padding: ${hasBadges ? 88 : 112}px 64px 0; text-align: center;
    display: flex; flex-direction: column; align-items: center;
  }
  h1 {
    margin: 30px 0 0; font-size: 122px; line-height: 0.98; font-weight: 850;
    letter-spacing: -0.04em; color: #FFFFFF;
    text-shadow: 0 14px 40px rgba(0,0,0,0.48);
  }
  .stage {
    position: relative; z-index: 3; margin-top: ${hasBadges ? 48 : 80}px; width: 100%;
    display: flex; justify-content: center;
  }
  .glow {
    position: absolute; top: 100px; width: 960px; height: 960px; border-radius: 50%;
    background: radial-gradient(circle, rgba(206,239,148,0.28) 0%, rgba(206,239,148,0) 70%);
    filter: blur(46px); z-index: -1;
  }
</style></head>
<body>
  <img class="bg-img" src="${shot.bg}" alt="">
  <div class="top-scrim"></div>
  <div class="copy">
    <div class="pill"><span class="pill-dot"></span><span>${shot.pill}</span></div>
    <h1>${shot.line1}<br><span class="lime">${shot.line2}</span></h1>
    ${renderBadges(shot.badges)}
  </div>
  <div class="stage">
    <div class="glow"></div>
    ${phoneFrameHtml('f1', shot.scene, { width: 976, height: 2112, radius: 152, bezel: 25, scrollY: shot.scrollY, keepTop: shot.keepTop })}
  </div>
  ${IFRAME_POLISH_JS}
</body></html>`;
}

function renderHeaderHtml() {
  // 3840 x 1646 Product Page Header (21:9 ultra-wide, key elements safely centered)
  return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><style>
  ${COMMON_CSS}
  body { width: 3840px; height: 1646px; position: relative; display: flex; align-items: center; justify-content: center; }
  .scrim {
    position: absolute; inset: 0; z-index: 1;
    background: radial-gradient(ellipse 68% 84% at 50% 50%, rgba(5,24,20,0.74) 0%, rgba(5,24,20,0.42) 65%, rgba(5,24,20,0.68) 100%);
  }
  .safe-center {
    position: relative; z-index: 3; width: 2580px; height: 1360px;
    display: flex; align-items: center; justify-content: space-between; gap: 100px;
  }
  .left { flex: 1; display: flex; flex-direction: column; align-items: flex-start; }
  .brand-row { display: flex; align-items: center; gap: 40px; margin-bottom: 52px; }
  .app-icon {
    width: 192px; height: 192px; border-radius: 44px;
    box-shadow: 0 28px 64px rgba(0,0,0,0.58), 0 0 0 3px rgba(206,239,148,0.45), 0 0 42px rgba(206,239,148,0.22);
  }
  .brand-meta { display: flex; flex-direction: column; gap: 10px; }
  .brand-kicker { font-size: 34px; font-weight: 750; letter-spacing: 0.12em; text-transform: uppercase; color: #CEEF94; }
  .brand-name { font-size: 62px; font-weight: 850; letter-spacing: -0.025em; color: #FFFFFF; }
  h1 {
    margin: 0; font-size: 162px; line-height: 0.97; font-weight: 850; letter-spacing: -0.04em;
    color: #FFFFFF; text-shadow: 0 20px 52px rgba(0,0,0,0.50);
  }
  .chips { display: flex; flex-wrap: wrap; gap: 24px; margin-top: 64px; }
  .chip {
    display: inline-flex; align-items: center; gap: 16px;
    padding: 22px 40px; border-radius: 999px;
    background: rgba(11, 42, 35, 0.78); border: 2.5px solid rgba(206, 239, 148, 0.46);
    color: #F7F6EE; font-size: 36px; font-weight: 700; backdrop-filter: blur(16px);
    box-shadow: 0 16px 36px rgba(0,0,0,0.34);
  }
  .chip-dot { width: 14px; height: 14px; border-radius: 50%; background: #CEEF94; box-shadow: 0 0 14px #CEEF94; }
  .right {
    position: relative; width: 1120px; height: 1360px;
    display: flex; align-items: center; justify-content: center;
  }
  .phone-back {
    position: absolute; right: 10px; top: 96px; transform: rotate(7deg) scale(0.93); opacity: 0.96;
  }
  .phone-front {
    position: relative; z-index: 4; transform: translateX(-130px) rotate(-3deg);
  }
  .halo {
    position: absolute; width: 980px; height: 980px; border-radius: 50%;
    background: radial-gradient(circle, rgba(206,239,148,0.34) 0%, rgba(206,239,148,0) 70%);
    filter: blur(54px); z-index: 0;
  }
</style></head>
<body>
  <img class="bg-img" src="/bg/bg-banner.jpg" alt="">
  <div class="scrim"></div>
  <div class="safe-center">
    <div class="left">
      <div class="brand-row">
        <img class="app-icon" src="/icon/AppIcon-512@2x.png" alt="">
        <div class="brand-meta">
          <span class="brand-kicker">Precision Indoor Climate</span>
          <span class="brand-name">VPD Calculator AI</span>
        </div>
      </div>
      <h1>Dial In VPD.<br><span class="lime">Fix Humidity.</span></h1>
      <div class="chips">
        <span class="chip"><span class="chip-dot"></span>3-Day Free Trial</span>
        <span class="chip"><span class="chip-dot"></span>Every Tent Side by Side</span>
        <span class="chip"><span class="chip-dot"></span>Zero-Retention AI</span>
      </div>
    </div>
    <div class="right">
      <div class="halo"></div>
      <div class="phone-back">
        ${phoneFrameHtml('hb', 'shot-ai', { width: 576, height: 1246, radius: 90, bezel: 16, keepTop: true })}
      </div>
      <div class="phone-front">
        ${phoneFrameHtml('hf', 'shot-dial', { width: 626, height: 1354, radius: 96, bezel: 18 })}
      </div>
    </div>
  </div>
  ${IFRAME_POLISH_JS}
</body></html>`;
}

function renderSearchResultsHtml() {
  // 1920 x 1280 Search Results Asset (3:2 aspect ratio, zero clutter, maximum CTR)
  return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><style>
  ${COMMON_CSS}
  body { width: 1920px; height: 1280px; position: relative; display: flex; flex-direction: column; align-items: center; }
  .scrim {
    position: absolute; inset: 0; z-index: 1;
    background: linear-gradient(180deg, rgba(4,20,16,0.84) 0%, rgba(4,20,16,0.44) 45%, rgba(4,20,16,0.72) 100%);
  }
  .top {
    position: relative; z-index: 3; width: 100%; padding: 66px 90px 0; text-align: center;
    display: flex; flex-direction: column; align-items: center;
  }
  .pill { padding: 11px 26px; font-size: 22px; }
  h1 {
    margin: 26px 0 0; font-size: 98px; line-height: 1.01; font-weight: 850; letter-spacing: -0.036em;
    color: #FFFFFF; text-shadow: 0 14px 36px rgba(0,0,0,0.52);
  }
  .phones {
    position: relative; z-index: 3; margin-top: 54px; display: flex; align-items: flex-start; justify-content: center; gap: 62px;
  }
  .p-side { transform: translateY(58px); }
  .p-main { transform: translateY(0); z-index: 4; }
  .halo {
    position: absolute; top: 80px; width: 1020px; height: 680px; border-radius: 50%;
    background: radial-gradient(circle, rgba(206,239,148,0.30) 0%, rgba(206,239,148,0) 70%);
    filter: blur(48px); z-index: -1;
  }
</style></head>
<body>
  <img class="bg-img" src="/bg/bg-banner.jpg" alt="">
  <div class="scrim"></div>
  <div class="top">
    <div class="pill"><span class="pill-dot"></span><span>LEAF VPD • EXACT RH FIX • ZERO-RETENTION AI</span></div>
    <h1>Dial In VPD. <span class="lime">Fix Humidity Fast.</span></h1>
  </div>
  <div class="phones">
    <div class="halo"></div>
    <div class="p-side">
      ${phoneFrameHtml('s1', 'shot-rooms', { width: 478, height: 1034, radius: 76, bezel: 14 })}
    </div>
    <div class="p-main">
      ${phoneFrameHtml('s2', 'shot-dial', { width: 530, height: 1148, radius: 82, bezel: 15 })}
    </div>
    <div class="p-side">
      ${phoneFrameHtml('s3', 'shot-ai', { width: 478, height: 1034, radius: 76, bezel: 14, keepTop: true })}
    </div>
  </div>
  ${IFRAME_POLISH_JS}
</body></html>`;
}

function renderPaywallReviewHtml(plan) {
  // Exact 1290 x 2796 hard-paywall review screenshot (no Preview pill, no close button, no free escape)
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<style>
  html, body { margin: 0; padding: 0; width: 1290px; height: 2796px; overflow: hidden; background: #F7F6EE; }
  iframe { border: 0; width: 430px; height: 932px; transform: scale(3); transform-origin: 0 0; display: block; }
</style>
</head>
<body>
<iframe id="f" src="/app/index.html#shot-paywall"></iframe>
<script>
  const f = document.getElementById('f');
  f.addEventListener('load', () => {
    setTimeout(() => {
      const d = f.contentDocument;
      if (!d) return;
      const targetPlan = '${plan}';
      const btn = d.querySelector('[data-arg="' + targetPlan + '"]');
      if (btn) btn.click();
      setTimeout(() => {
        d.querySelectorAll('.pwv, .pwprev').forEach(el => { el.style.display = 'none'; });
        d.querySelectorAll('p, div, span').forEach(el => {
          if (el.children.length === 0 && /preview|demo/i.test((el.textContent || '').trim())) el.style.display = 'none';
        });
      }, 150);
    }, 380);
  });
</script>
</body>
</html>`;
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1');
  if (url.pathname.startsWith('/render/shot/')) {
    const idx = Number(url.pathname.split('/').pop());
    const shot = SHOTS[idx];
    if (!shot) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(renderScreenshotHtml(shot));
    return;
  }
  if (url.pathname === '/render/header') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(renderHeaderHtml());
    return;
  }
  if (url.pathname === '/render/search') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(renderSearchResultsHtml());
    return;
  }
  if (url.pathname === '/render/paywall/year' || url.pathname === '/render/paywall/week') {
    const plan = url.pathname.endsWith('week') ? 'week' : 'year';
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(renderPaywallReviewHtml(plan));
    return;
  }
  let filePath = null;
  if (url.pathname.startsWith('/app/')) {
    filePath = path.join(ROOT, 'artifact', url.pathname.slice(5));
  } else if (url.pathname.startsWith('/bg/')) {
    filePath = path.join(ROOT, 'store-assets', 'bg', url.pathname.slice(4));
  } else if (url.pathname.startsWith('/icon/')) {
    filePath = path.join(ROOT, 'ios', 'App', 'App', 'Assets.xcassets', 'AppIcon.appiconset', url.pathname.slice(6));
  }
  if (filePath && fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
    fs.createReadStream(filePath).pipe(res);
    return;
  }
  res.writeHead(404);
  res.end('Not found');
});

await new Promise(r => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'vpd-aso-v2-'));

async function capture(route, outFile, w, h) {
  const out = path.join(OUT_DIR, outFile);
  await execFileAsync(CHROME, [
    '--headless=new',
    '--hide-scrollbars',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-background-networking',
    '--disable-component-update',
    '--user-data-dir=' + prof,
    '--force-device-scale-factor=1',
    `--window-size=${w},${h}`,
    '--virtual-time-budget=2600',
    '--screenshot=' + out,
    `http://127.0.0.1:${port}${route}`,
  ], { timeout: 30000 });
  const buf = fs.readFileSync(out);
  const pw = buf.readUInt32BE(16);
  const ph = buf.readUInt32BE(20);
  const colorType = buf[25];
  if (pw !== w || ph !== h || colorType !== 2) {
    throw new Error(`Invalid PNG ${outFile}: got ${pw}x${ph} colorType=${colorType}, expected ${w}x${h} colorType=2`);
  }
  console.log(`OK ${outFile}: ${pw}x${ph} colorType=${colorType} (${Math.round(buf.length / 1024)} KB)`);
}

try {
  for (let i = 0; i < SHOTS.length; i++) {
    await capture(`/render/shot/${i}`, SHOTS[i].file, 1206, 2622);
  }
  await capture('/render/header', 'header-3840x1646.png', 3840, 1646);
  await capture('/render/search', 'search-results-1920x1280.png', 1920, 1280);
  await capture('/render/paywall/year', 'paywall-review-yearly.png', 1290, 2796);
  await capture('/render/paywall/week', 'paywall-review-weekly.png', 1290, 2796);
  console.log('ALL 11 STORE ASSETS RENDERED & VERIFIED!');
} finally {
  fs.rmSync(prof, { recursive: true, force: true });
  server.close();
}
