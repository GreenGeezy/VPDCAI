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

// The app's mark: the 3/4 dial with the leaf pointer resting inside the target zone. Same tokens as the app.
const T = { pine: 'oklch(32.4% 0.05 179)', lime: 'oklch(90.8% 0.122 125)', track: 'oklch(46% 0.045 176)', paper: 'oklch(97.2% 0.011 101)', rule: 'oklch(88.5% 0.016 120)', zoneInk: 'oklch(45% 0.11 135)' };
const P = (deg, r = 11) => { const a = (deg * Math.PI) / 180; return `${(16 + r * Math.sin(a)).toFixed(3)} ${(16 - r * Math.cos(a)).toFixed(3)}`; };
const mark = (cx, cy, scale, c) => `<g transform="translate(${cx} ${cy}) scale(${scale}) translate(-16 -16)" fill="none" stroke-linecap="round">
  <path d="M8.2 23.8A11 11 0 1 1 23.8 23.8" stroke="${c.track}" stroke-width="2.3"/>
  <path d="M${P(-12)}A11 11 0 0 1 ${P(36)}" stroke="${c.zone}" stroke-width="2.3"/>
  <g transform="rotate(12 16 16.6)">
    <path d="M16 7.5c3.5 2.8 3.7 6.4 0 9.1c-3.7-2.7-3.5-6.3 0-9.1z" fill="${c.leaf}"/>
    <path d="M16 10v5.4" stroke="${c.rib}" stroke-width=".7"/>
  </g>
  <circle cx="16" cy="16.6" r="1.35" fill="${c.leaf}"/>
</g>`;
const svg = (size, bg, body) => `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}"><rect width="${size}" height="${size}" fill="${bg}"/>${body}</svg>`;

const icon = svg(1024, T.pine, mark(512, 540, 25, { track: T.track, zone: T.lime, leaf: T.lime, rib: T.pine }));
const splash = svg(2732, T.paper, mark(1366, 1380, 13, { track: T.rule, zone: T.zoneInk, leaf: T.pine, rib: T.paper }));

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

render(icon, 1024, path.join(assets, 'AppIcon.appiconset/AppIcon-512@2x.png'));
render(splash, 2732, ['splash-2732x2732.png', 'splash-2732x2732-1.png', 'splash-2732x2732-2.png'].map((f) => path.join(assets, 'Splash.imageset', f)));
fs.rmSync(tmp, { recursive: true, force: true });
