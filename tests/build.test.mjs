// Release build, client/server contract and secret hygiene. Run: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { releaseConfig, injectRelease } from '../tools/build-www.mjs';
import { OBSERVATION_TYPES, FOLLOW_UPS, validateRequest } from '../convex/lib/insight.ts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const app = fs.readFileSync(path.join(root, 'artifact/index.html'), 'utf8');
const grab = (name) => { const m = app.match(new RegExp(`const ${name}=(\\{[^;]*\\}|\\[[^;]*\\]);`)); assert.ok(m, name); return Function(`return ${m[1]}`)(); };

test('the app and the server agree on every enum', () => {
  assert.deepEqual(grab('OBT'), { explain_pair: [...OBSERVATION_TYPES.explain_pair], recap_week: [...OBSERVATION_TYPES.recap_week] });
  assert.deepEqual(grab('FUP'), [...FOLLOW_UPS]);
});

test('the app sends the fact shapes the server accepts', () => {
  // Same shapes as pairFacts()/weekFacts() in the app, including a missing leaf temperature.
  const pair = [
    { id: 'F1', metric: 'rh_pct', before: 58, after: 64.5 }, { id: 'F2', metric: 'air_vpd_kpa', before: 1.42, after: 1.17 },
    { id: 'F3', metric: 'air_temp_c', before: 26.1, after: 25.4 }, { id: 'F4', metric: 'leaf_temp_c', before: null, after: null },
    { id: 'F5', metric: 'days_between', value: 0.4 }, { id: 'F6', metric: 'target_zone_kpa', min: 1.2, max: 1.6 },
  ];
  assert.equal(validateRequest({ v: 1, task: 'explain_pair', facts: pair, appUserId: '$RCAnonymousID:abcdef0123', idem: 'k2x9-17a8c0' }).ok, true);
  for (const id of ['F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'W1', 'W2', 'W3', 'W4', 'W5']) assert.ok(app.includes(`id:'${id}'`), `app sends ${id}`);
});

test('release config: AI endpoint from the Convex site URL, Apple EULA default, no secrets', () => {
  const c = releaseConfig({ CONVEX_SITE_URL: 'https://happy-otter-123.convex.site/', REVENUECAT_IOS_KEY: 'appl_publicKey', APP_STORE_ID: '6700000000' });
  assert.equal(c.release, true);
  assert.equal(c.aiEndpoint, 'https://happy-otter-123.convex.site/ai/insight');
  assert.match(c.termsUrl, /apple\.com\/legal/);
  assert.equal(c.storeReviewUrl, 'https://apps.apple.com/app/id6700000000?action=write-review');
  assert.equal(releaseConfig({ RELEASE: '0' }).release, false);
});

test('release HTML loads config and the native bridge before the app, with a strict CSP', () => {
  const cfg = releaseConfig({ CONVEX_SITE_URL: 'https://happy-otter-123.convex.site' });
  const html = injectRelease(app, cfg);
  const iCfg = html.indexOf('window.VPD_CONFIG='), iNative = html.indexOf('<script src="native.js">'), iApp = html.lastIndexOf('<script>');
  assert.ok(iCfg > 0 && iCfg < iNative && iNative < iApp, 'config, then native.js, then the app');
  assert.match(html, /connect-src 'self' https:\/\/happy-otter-123\.convex\.site;/);
  assert.ok(html.indexOf('Content-Security-Policy') < html.indexOf('<style>'));
});

test('npm run build produces www/ with the bundled bridge', () => {
  execFileSync(process.execPath, [path.join(root, 'tools/build-www.mjs')], { cwd: root, env: { ...process.env, RELEASE: '1' }, stdio: 'pipe' });
  const native = fs.readFileSync(path.join(root, 'www/native.js'), 'utf8');
  assert.ok(native.includes('VPDNative'));
  assert.ok(native.length > 10000, 'plugins bundled');
  assert.ok(fs.readFileSync(path.join(root, 'www/index.html'), 'utf8').includes('"release":true'));
});

test('a thermometer photo can open the camera on both phones, with no camera permission on Android', () => {
  const android = fs.readFileSync(path.join(root, 'android/app/src/main/AndroidManifest.xml'), 'utf8');
  assert.match(android, /<queries>[\s\S]*IMAGE_CAPTURE[\s\S]*<\/queries>/);
  assert.ok(!android.includes('android.permission.CAMERA'));
  assert.match(fs.readFileSync(path.join(root, 'ios/App/App/Info.plist'), 'utf8'), /NSCameraUsageDescription/);
  assert.match(app, /<input type="file" id="cam" accept="image\/\*" capture="environment"/);
});

test('no secret keys anywhere in tracked or built files', () => {
  const files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { cwd: root, encoding: 'utf8' })
    .split('\n').filter((f) => f && !/\.(png|jpg|jar|webp)$/i.test(f)).concat(['www/index.html', 'www/native.js']);
  const bad = /\b(sk-or-v1-[A-Za-z0-9]{20,}|sk_[A-Za-z0-9]{20,}|sk-ant-[A-Za-z0-9-]{20,}|-----BEGIN [A-Z ]*PRIVATE KEY-----)/;
  for (const f of files) {
    const p = path.join(root, f);
    if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) continue;
    assert.equal(bad.test(fs.readFileSync(p, 'utf8')), false, `secret-looking text in ${f}`);
  }
});
