import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const ROOT = process.cwd();
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const SRC_ICON = 'C:\\Users\\elidu\\.gemini\\antigravity\\brain\\32f21e19-60b1-4502-ac83-e5dc6f5c532c\\vpd_calculator_ai_app_icon_1797785018234.jpg';
const ASSETS = path.join(ROOT, 'ios', 'App', 'App', 'Assets.xcassets');

function toOpaqueRgb(png) {
  let pos = 8, w = 0, h = 0, type = 0;
  const idat = [];
  while (pos < png.length) {
    const len = png.readUInt32BE(pos), name = png.toString('ascii', pos + 4, pos + 8), data = png.subarray(pos + 8, pos + 8 + len);
    if (name === 'IHDR') { w = data.readUInt32BE(0); h = data.readUInt32BE(4); type = data[9]; }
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
  const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (name, data) => { const n = Buffer.from(name, 'ascii'), l = Buffer.alloc(4), c = Buffer.alloc(4); l.writeUInt32BE(data.length); c.writeUInt32BE(crc(Buffer.concat([n, data]))); return Buffer.concat([l, n, data, c]); };
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(rgb, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

const b64 = fs.readFileSync(SRC_ICON).toString('base64');
const dataUrl = `data:image/jpeg;base64,${b64}`;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vpd-nb-icon-'));

function renderHtml(html, size, outs) {
  const page = path.join(tmp, `p-${size}.html`);
  const shot = path.join(tmp, `p-${size}.png`);
  fs.writeFileSync(page, html);
  execFileSync(CHROME, [
    '--headless=new', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check',
    `--user-data-dir=${path.join(tmp, 'prof')}`,
    '--force-device-scale-factor=1', `--window-size=${size},${size}`,
    `--screenshot=${shot}`, pathToFileURL(page).href
  ], { stdio: 'ignore' });
  const rgb = toOpaqueRgb(fs.readFileSync(shot));
  for (const out of outs) fs.writeFileSync(out, rgb);
  console.log(`${size}x${size} colorType=${rgb[25]} (${Math.round(rgb.length/1024)} KB) -> ${outs.map(o => path.relative(ROOT, o)).join(', ')}`);
}

try {
  // 1. 1024x1024 full-bleed square iOS App Store icon (slight 1.04x zoom for crisp bold presence at 29px-60px!)
  renderHtml(`<!doctype html><html><body style="margin:0;width:1024px;height:1024px;overflow:hidden;background:#07201A;">
    <img src="${dataUrl}" style="width:1024px;height:1024px;object-fit:cover;transform:scale(1.06);display:block;">
  </body></html>`, 1024, [path.join(ASSETS, 'AppIcon.appiconset', 'AppIcon-512@2x.png')]);

  // 2. 2732x2732 Launch Screen on exact warm ivory #f6f5ec matching LaunchScreen.storyboard
  renderHtml(`<!doctype html><html><body style="margin:0;width:2732px;height:2732px;overflow:hidden;background:#f6f5ec;display:grid;place-items:center;">
    <div style="width:620px;height:620px;border-radius:140px;overflow:hidden;box-shadow:0 36px 90px rgba(7,32,26,0.22), 0 0 0 2px rgba(7,32,26,0.08);">
      <img src="${dataUrl}" style="width:620px;height:620px;object-fit:cover;transform:scale(1.06);display:block;">
    </div>
  </body></html>`, 2732, [
    path.join(ASSETS, 'Splash.imageset', 'splash-2732x2732.png'),
    path.join(ASSETS, 'Splash.imageset', 'splash-2732x2732-1.png'),
    path.join(ASSETS, 'Splash.imageset', 'splash-2732x2732-2.png'),
  ]);
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
