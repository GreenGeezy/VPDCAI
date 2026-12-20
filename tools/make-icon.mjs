// Render the App Store icon (1024 x 1024) and the launch screen (2732 x 2732) from SVG with headless
// Chrome, then re-encode them as opaque RGB PNGs (App Store Connect rejects icons with an alpha channel).
//   node tools/make-icon.mjs
// Needs Google Chrome (set CHROME to its path if it isn't in the default Windows or macOS location).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const assets = path.join(root, 'ios/App/App/Assets.xcassets');
const chrome = process.env.CHROME || [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].find((p) => fs.existsSync(p));
if (!chrome) throw new Error('Chrome not found; set CHROME');

function pt(cx, cy, r, deg) {
  const a = (deg * Math.PI) / 180;
  return [cx + r * Math.sin(a), cy - r * Math.cos(a)];
}
function arcPath(cx, cy, r, a1, a2) {
  const [x1, y1] = pt(cx, cy, r, a1);
  const [x2, y2] = pt(cx, cy, r, a2);
  const large = Math.abs(a2 - a1) > 180 ? 1 : 0;
  return `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 ${large} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`;
}
function ticksSvg(cx, cy, rInner, rOuter, majorColor, minorColor) {
  const parts = [];
  for (let i = 0; i <= 12; i++) {
    const deg = -135 + i * 22.5;
    const major = i % 3 === 0;
    const ri = major ? rInner - 8 : rInner;
    const [x1, y1] = pt(cx, cy, ri, deg);
    const [x2, y2] = pt(cx, cy, rOuter, deg);
    parts.push(`<line x1="${x1.toFixed(2)}" y1="${y1.toFixed(2)}" x2="${x2.toFixed(2)}" y2="${y2.toFixed(2)}" stroke="${major ? majorColor : minorColor}" stroke-width="${major ? 8 : 5}" stroke-linecap="round"/>`);
  }
  return parts.join('\n');
}

// Precision botanical VPD dial mark: deep pine instrument backdrop, glowing citrus-lime target zone,
// and sculptural split-tone droplet-leaf pointer aimed cleanly into the zone.
export const iconSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
  <defs>
    <radialGradient id="bgGrad" cx="50%" cy="42%" r="72%" fx="50%" fy="36%">
      <stop offset="0%" stop-color="#1c5042"/>
      <stop offset="55%" stop-color="#0f3128"/>
      <stop offset="100%" stop-color="#081c17"/>
    </radialGradient>
    <radialGradient id="plateGrad" cx="50%" cy="35%" r="60%">
      <stop offset="0%" stop-color="#1f5849" stop-opacity="0.58"/>
      <stop offset="75%" stop-color="#0d2b23" stop-opacity="0.72"/>
      <stop offset="100%" stop-color="#071914" stop-opacity="0.88"/>
    </radialGradient>
    <linearGradient id="zoneGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#ebffb2"/>
      <stop offset="45%" stop-color="#ccf56c"/>
      <stop offset="100%" stop-color="#9ad936"/>
    </linearGradient>
    <filter id="limeGlow" filterUnits="userSpaceOnUse" x="0" y="0" width="1024" height="1024">
      <feGaussianBlur stdDeviation="22" result="blur"/>
      <feMerge>
        <feMergeNode in="blur"/>
        <feMergeNode in="SourceGraphic"/>
      </feMerge>
    </filter>
    <filter id="needleShadow" filterUnits="userSpaceOnUse" x="0" y="0" width="1024" height="1024">
      <feDropShadow dx="0" dy="14" stdDeviation="16" flood-color="#04120e" flood-opacity="0.72"/>
    </filter>
    <linearGradient id="leafLeft" x1="20%" y1="0%" x2="80%" y2="100%">
      <stop offset="0%" stop-color="#fafbf2"/>
      <stop offset="55%" stop-color="#e5f9ae"/>
      <stop offset="100%" stop-color="#c6f06a"/>
    </linearGradient>
    <linearGradient id="leafRight" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#ccf46f"/>
      <stop offset="65%" stop-color="#98d635"/>
      <stop offset="100%" stop-color="#6da922"/>
    </linearGradient>
    <linearGradient id="pivotRing" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#faf8f0"/>
      <stop offset="100%" stop-color="#d5d3c4"/>
    </linearGradient>
  </defs>

  <rect width="1024" height="1024" fill="url(#bgGrad)"/>

  <circle cx="512" cy="536" r="402" fill="url(#plateGrad)" stroke="#2f7060" stroke-opacity="0.5" stroke-width="4"/>
  <circle cx="512" cy="536" r="394" fill="none" stroke="#061511" stroke-opacity="0.6" stroke-width="5"/>

  ${ticksSvg(512, 536, 362, 378, 'rgba(246,245,236,0.56)', 'rgba(246,245,236,0.24)')}

  <!-- Recessed 270-degree dial track -->
  <path d="${arcPath(512, 536, 304, -135, 135)}" fill="none" stroke="#061612" stroke-width="78" stroke-linecap="round" opacity="0.72"/>
  <path d="${arcPath(512, 536, 304, -135, 135)}" fill="none" stroke="#2d6859" stroke-width="64" stroke-linecap="round"/>
  <path d="${arcPath(512, 536, 304, -135, 135)}" fill="none" stroke="#3a7d6c" stroke-width="54" stroke-linecap="round" opacity="0.35"/>

  <!-- Glowing Target Zone Arc (-16 deg to +48 deg) -->
  <path d="${arcPath(512, 536, 304, -16, 48)}" fill="none" stroke="#bef257" stroke-width="76" stroke-linecap="round" opacity="0.3" filter="url(#limeGlow)"/>
  <path d="${arcPath(512, 536, 304, -16, 48)}" fill="none" stroke="url(#zoneGrad)" stroke-width="68" stroke-linecap="round"/>
  <path d="${arcPath(512, 536, 314, -12, 44)}" fill="none" stroke="#f6ffd8" stroke-width="7" stroke-linecap="round" opacity="0.72"/>

  <!-- Sculptural Droplet-Leaf Pointer aimed cleanly into the sweet spot (+16 deg) with crisp gap to arc -->
  <g transform="rotate(16 512 536)" filter="url(#needleShadow)">
    <path d="M 512 284 C 436 364, 422 456, 512 536 C 602 456, 588 364, 512 284 Z" fill="#09211a" stroke="#09211a" stroke-width="16" stroke-linejoin="round"/>
    <path d="M 512 284 C 436 364, 422 456, 512 536 Z" fill="url(#leafLeft)"/>
    <path d="M 512 284 C 588 364, 602 456, 512 536 Z" fill="url(#leafRight)"/>
    <path d="M 512 346 L 512 508" stroke="#0f3128" stroke-width="11" stroke-linecap="round" opacity="0.78"/>
  </g>

  <!-- Precision Center Pivot Jewel -->
  <circle cx="512" cy="536" r="64" fill="#081d17"/>
  <circle cx="512" cy="536" r="50" fill="url(#pivotRing)"/>
  <circle cx="512" cy="536" r="24" fill="#0f3128"/>
  <circle cx="505" cy="529" r="7" fill="#cdf56d" opacity="0.92"/>

  <!-- Minimal equilibrium dot at bottom opening -->
  <circle cx="512" cy="774" r="14" fill="#2f6b5c"/>
  <circle cx="512" cy="774" r="6" fill="#cdf56d" opacity="0.8"/>
</svg>`;

export const splashSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="2732" height="2732" viewBox="0 0 2732 2732">
  <defs>
    <linearGradient id="sZone" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#c6f266"/>
      <stop offset="100%" stop-color="#76bf24"/>
    </linearGradient>
    <linearGradient id="sLeafL" x1="20%" y1="0%" x2="80%" y2="100%">
      <stop offset="0%" stop-color="#1e5648"/>
      <stop offset="100%" stop-color="#11362c"/>
    </linearGradient>
    <linearGradient id="sLeafR" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#154136"/>
      <stop offset="100%" stop-color="#0b241d"/>
    </linearGradient>
  </defs>
  <!-- Exact warm ivory match to LaunchScreen.storyboard (0.965, 0.961, 0.925 = #f6f5ec) -->
  <rect width="2732" height="2732" fill="#f6f5ec"/>
  <g transform="translate(1366 1366) scale(0.84) translate(-512 -536)">
    <path d="${arcPath(512, 536, 304, -135, 135)}" fill="none" stroke="#dfe1d5" stroke-width="64" stroke-linecap="round"/>
    <path d="${arcPath(512, 536, 304, -16, 48)}" fill="none" stroke="url(#sZone)" stroke-width="68" stroke-linecap="round"/>
    <g transform="rotate(16 512 536)">
      <path d="M 512 284 C 436 364, 422 456, 512 536 Z" fill="url(#sLeafL)"/>
      <path d="M 512 284 C 588 364, 602 456, 512 536 Z" fill="url(#sLeafR)"/>
      <path d="M 512 346 L 512 508" stroke="#ccf56c" stroke-width="11" stroke-linecap="round"/>
    </g>
    <circle cx="512" cy="536" r="56" fill="#f6f5ec"/>
    <circle cx="512" cy="536" r="44" fill="#12382e"/>
    <circle cx="512" cy="536" r="17" fill="#ccf56c"/>
  </g>
</svg>`;

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vpd-icon-'));
function render(markup, size, out) {
  const page = path.join(tmp, 'p.html'), shot = path.join(tmp, 'p.png');
  fs.writeFileSync(page, `<!DOCTYPE html><html><body style="margin:0;overflow:hidden">${markup}</body></html>`);
  execFileSync(chrome, ['--headless=new', '--hide-scrollbars', '--no-first-run', `--user-data-dir=${path.join(tmp, 'prof')}`,
    '--force-device-scale-factor=1', `--window-size=${size},${size}`, `--screenshot=${shot}`, pathToFileURL(page).href], { stdio: 'ignore' });
  const data = toOpaqueRgb(fs.readFileSync(shot));
  for (const o of [].concat(out)) fs.writeFileSync(o, data);
  console.log(`${size}x${size} opaque RGB -> ${[].concat(out).map((o) => path.relative(root, o)).join(', ')}`);
}

// ---- minimal PNG decode (8-bit RGB or RGBA, non-interlaced) and opaque RGB encode ----
function toOpaqueRgb(png) {
  let pos = 8, w = 0, h = 0, type = 0;
  const idat = [];
  while (pos < png.length) {
    const len = png.readUInt32BE(pos), name = png.toString('ascii', pos + 4, pos + 8), data = png.subarray(pos + 8, pos + 8 + len);
    if (name === 'IHDR') { w = data.readUInt32BE(0); h = data.readUInt32BE(4); type = data[9]; if (data[8] !== 8 || data[12] !== 0) throw new Error('unsupported PNG'); }
    if (name === 'IDAT') idat.push(data);
    pos += 12 + len;
  }
  const bpp = type === 6 ? 4 : type === 2 ? 3 : 0;
  if (!bpp) throw new Error('unsupported color type ' + type);
  const raw = zlib.inflateSync(Buffer.concat(idat)), stride = w * bpp, px = Buffer.alloc(h * stride);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)], src = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)), row = px.subarray(y * stride, (y + 1) * stride), up = y ? px.subarray((y - 1) * stride, y * stride) : null;
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? row[x - bpp] : 0, b = up ? up[x] : 0, c = up && x >= bpp ? up[x - bpp] : 0;
      const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
      const pred = [0, a, b, (a + b) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b : c][f];
      row[x] = (src[x] + pred) & 255;
    }
  }
  const rgb = Buffer.alloc(h * (w * 3 + 1));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let k = 0; k < 3; k++) rgb[y * (w * 3 + 1) + 1 + x * 3 + k] = px[y * stride + x * bpp + k];
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(rgb, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}
const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
function crc(buf) { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
function chunk(name, data) { const n = Buffer.from(name, 'ascii'), l = Buffer.alloc(4), c = Buffer.alloc(4); l.writeUInt32BE(data.length); c.writeUInt32BE(crc(Buffer.concat([n, data]))); return Buffer.concat([l, n, data, c]); }

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  render(iconSvg, 1024, path.join(assets, 'AppIcon.appiconset/AppIcon-512@2x.png'));
  render(splashSvg, 2732, ['splash-2732x2732.png', 'splash-2732x2732-1.png', 'splash-2732x2732-2.png'].map((f) => path.join(assets, 'Splash.imageset', f)));
  fs.rmSync(tmp, { recursive: true, force: true });
}
