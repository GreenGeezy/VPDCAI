// Build the store bundle: www/index.html + www/native.js from artifact/index.html.
//
// artifact/index.html is the single source of the app. In the browser (and the Claude artifact) it runs
// in preview mode: nothing is charged, no model is called and debug tools are visible. This script turns
// on release mode by injecting window.VPD_CONFIG, and bundles the Capacitor bridge (app/native.js).
//
// Values come from environment variables (Codemagic environment group, or a local shell):
//   CONVEX_SITE_URL         https://<deployment>.convex.site   (AI endpoint host; empty = AI off, local summaries)
//   REVENUECAT_IOS_KEY      RevenueCat public Apple SDK key (appl_...). Public by design; never a secret key.
//   REVENUECAT_ANDROID_KEY  RevenueCat public Google SDK key (goog_...), optional
//   PRIVACY_URL, TERMS_URL, SUPPORT_URL   public pages (TERMS_URL defaults to Apple's standard EULA)
//   APP_STORE_ID            numeric App Store ID, used for the "Rate in the App Store" link
//   RELEASE=0               build with preview mode kept on (for debugging a device build)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'www');
const env = process.env;

export function releaseConfig(e = env) {
  const site = (e.CONVEX_SITE_URL || '').replace(/\/+$/, '');
  const appId = (e.APP_STORE_ID || '').trim();
  return {
    release: e.RELEASE !== '0',
    aiEndpoint: site ? `${site}/ai/insight` : '',
    revenuecatIosKey: e.REVENUECAT_IOS_KEY || '',
    revenuecatAndroidKey: e.REVENUECAT_ANDROID_KEY || '',
    entitlement: e.PRO_ENTITLEMENT || 'vpd_pro',
    termsUrl: e.TERMS_URL || 'https://www.apple.com/legal/internet-services/itunes/dev/stdeula/',
    privacyUrl: e.PRIVACY_URL || '',
    supportUrl: e.SUPPORT_URL || '',
    storeReviewUrl: /^\d+$/.test(appId) ? `https://apps.apple.com/app/id${appId}?action=write-review` : '',
    androidTermsUrl: e.ANDROID_TERMS_URL || 'https://play.google.com/about/play-terms/',
    androidReviewUrl: 'https://play.google.com/store/apps/details?id=com.mastergrowbot.vpdcalculatorai',
    trialReminder: false,
  };
}

export function injectRelease(html, cfg) {
  const tag = '<script>';
  const i = html.lastIndexOf(tag); // the app script is the last inline script
  if (i < 0) throw new Error('app script not found in artifact/index.html');
  const connect = cfg.aiEndpoint ? ` ${new URL(cfg.aiEndpoint).origin}` : '';
  const csp = `<meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'${connect}; object-src 'none'; base-uri 'none'">`;
  const head = html.indexOf('<meta charset');
  const withCsp = head >= 0 ? html.slice(0, html.indexOf('>', head) + 1) + '\n' + csp + html.slice(html.indexOf('>', head) + 1) : html;
  const j = withCsp.lastIndexOf(tag);
  const boot = `<script>window.VPD_CONFIG=${JSON.stringify(cfg).replace(/</g, '\\u003c')};</script>\n<script src="native.js"></script>\n`;
  return withCsp.slice(0, j) + boot + withCsp.slice(j);
}

async function main() {
  const cfg = releaseConfig();
  const html = fs.readFileSync(path.join(root, 'artifact', 'index.html'), 'utf8');
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, 'index.html'), injectRelease(html, cfg));
  // Shown instead of a blank or colorless screen when Android's WebView is older than capacitor.config.json allows.
  fs.copyFileSync(path.join(root, 'artifact', 'update-needed.html'), path.join(out, 'update-needed.html'));
  await build({
    entryPoints: [path.join(root, 'app', 'native.js')],
    bundle: true, format: 'iife', platform: 'browser', target: ['safari15', 'chrome100'],
    minify: true, legalComments: 'none', outfile: path.join(out, 'native.js'), logLevel: 'warning',
  });
  // An Android release needs the Google key instead of the two Apple values.
  const need = env.RELEASE_PLATFORM === 'android' ? ['aiEndpoint', 'revenuecatAndroidKey', 'privacyUrl', 'supportUrl'] : ['aiEndpoint', 'revenuecatIosKey', 'privacyUrl', 'supportUrl', 'storeReviewUrl'];
  const missing = need.filter((k) => !cfg[k]);
  console.log(`www/ built (release ${cfg.release ? 'on' : 'off'})${missing.length ? '. Not set yet: ' + missing.join(', ') : ''}`);
  if (cfg.release && env.REQUIRE_RELEASE_CONFIG === "1" && missing.length) {
    console.error(`REQUIRE_RELEASE_CONFIG=1: this release build is missing ${missing.join(', ')}.`);
    process.exit(1);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
