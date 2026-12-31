// Native bridge for the store build. Bundled by tools/build-www.mjs into www/native.js and exposed
// as window.VPDNative before the app script runs. The app (artifact/index.html) calls only these
// methods, and only when VPD_CONFIG.release is true, so the browser prototype never touches them.
import { Capacitor, SystemBars, registerPlugin } from '@capacitor/core';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import { Preferences } from '@capacitor/preferences';
import { LocalNotifications } from '@capacitor/local-notifications';
import { Browser } from '@capacitor/browser';
import { Filesystem, Directory, Encoding } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { AppReview } from '@capawesome/capacitor-app-review';
import { Purchases } from '@revenuecat/purchases-capacitor';

const BACKUP_KEY = 'vpd-calculator-ai.v1';
const REMIND_ID = 1001;
const TRIAL_ID = 1002;
let cfg = {};
let configured = false;
let current = null; // RevenueCat current offering

const platform = Capacitor.getPlatform();
const Screen = platform === 'android' ? registerPlugin('VPDScreen') : null; // android/.../ScreenPlugin.java
const entitlementOf = (info) => !!(info && info.entitlements && info.entitlements.active && info.entitlements.active[cfg.entitlement || 'vpd_pro']);

async function ready() {
  if (configured) return true;
  const apiKey = platform === 'android' ? cfg.revenuecatAndroidKey : cfg.revenuecatIosKey;
  if (!apiKey) return false;
  await Purchases.configure({ apiKey });
  configured = true;
  await Purchases.addCustomerInfoUpdateListener((info) => {
    window.dispatchEvent(new CustomEvent('vpd-pro', { detail: entitlementOf(info) }));
  });
  return true;
}

async function loadOffering() {
  if (current) return current;
  const o = await Purchases.getOfferings();
  current = (o && o.current) || null;
  return current;
}

const pkgFor = (off, plan) => plan === 'life' ? off.lifetime || null : (plan === 'year' ? off.annual : off.weekly) ||
  off.availablePackages.find((p) => p.packageType === (plan === 'year' ? 'ANNUAL' : 'WEEKLY'));

async function permission() {
  let p = await LocalNotifications.checkPermissions();
  if (p.display === 'prompt' || p.display === 'prompt-with-rationale') p = await LocalNotifications.requestPermissions();
  return p.display === 'granted';
}

window.VPDNative = {
  platform,

  async init(config) {
    cfg = config || {};
    try { await ready(); } catch (e) { console.warn('revenuecat_configure_failed'); }
  },

  // Haptics: the web layer decides when; this maps its kinds onto the Taptic Engine.
  haptic(kind) {
    const run = {
      tick: () => Haptics.selectionChanged(),
      selection: () => Haptics.impact({ style: ImpactStyle.Light }),
      light: () => Haptics.impact({ style: ImpactStyle.Light }),
      medium: () => Haptics.impact({ style: ImpactStyle.Medium }),
      heavy: () => Haptics.impact({ style: ImpactStyle.Heavy }),
      warning: () => Haptics.notification({ type: NotificationType.Warning }),
      success: () => Haptics.notification({ type: NotificationType.Success }),
    }[kind] || (() => Haptics.impact({ style: ImpactStyle.Light }));
    run().catch(() => {});
  },

  // WebView storage can be cleared by the OS under pressure; keep a durable copy in UserDefaults.
  save(json) { Preferences.set({ key: BACKUP_KEY, value: json }).catch(() => {}); },
  async load() { const r = await Preferences.get({ key: BACKUP_KEY }); return r.value || null; },

  async entitled() {
    if (!(await ready())) return null;
    const { customerInfo } = await Purchases.getCustomerInfo();
    return entitlementOf(customerInfo);
  },

  // Localized prices straight from the store, e.g. { week: { n: 3.99, s: '$3.99', c: 'USD' }, year: {...} }.
  async offerings() {
    if (!(await ready())) return null;
    const off = await loadOffering();
    if (!off) return null;
    const out = {};
    for (const plan of ['week', 'year', 'life']) {
      const p = pkgFor(off, plan);
      if (p) out[plan] = { n: p.product.price, s: p.product.priceString, c: p.product.currencyCode };
    }
    return out;
  },

  // Apple decides intro-offer eligibility per subscription group; check the annual product.
  // Google Play only returns offers this account can still use, so a free phase means eligible.
  async eligibility() {
    if (!(await ready())) return 'unknown';
    const off = await loadOffering();
    const p = off && (pkgFor(off, 'year') || pkgFor(off, 'week'));
    if (!p) return 'unknown';
    if (platform === 'android') return p.product.defaultOption && p.product.defaultOption.freePhase ? 'eligible' : 'ineligible';
    const id = p.product.identifier;
    const r = await Purchases.checkTrialOrIntroductoryPriceEligibility({ productIdentifiers: [id] });
    const st = r && r[id] && r[id].status;
    return st === 2 ? 'eligible' : st === 1 || st === 3 ? 'ineligible' : 'unknown';
  },

  async purchase(plan) {
    if (!(await ready())) return { error: 'not_configured' };
    const off = await loadOffering();
    const aPackage = off && pkgFor(off, plan);
    if (!aPackage) return { error: 'no_package' };
    try {
      const { customerInfo } = await Purchases.purchasePackage({ aPackage });
      return { active: entitlementOf(customerInfo) };
    } catch (e) {
      if (e && (e.userCancelled || e.code === '1')) return { cancelled: true };
      if (e && e.code === '20') return { pending: true };
      return { error: (e && e.code) || 'unknown' };
    }
  },

  async restore() {
    if (!(await ready())) throw new Error('not_configured');
    const { customerInfo } = await Purchases.restorePurchases();
    return entitlementOf(customerInfo);
  },

  // Google reviewers can't use a trial. The pass is a RevenueCat customer ID with Pro granted from the
  // dashboard, so nothing secret ships in the app and removing the grant switches it off.
  async reviewPass(code) {
    const id = String(code || '').trim().toLowerCase();
    if (!/^play-review-[a-z0-9]{8,40}$/.test(id) || !(await ready())) return false;
    const { customerInfo } = await Purchases.logIn({ appUserID: id });
    if (entitlementOf(customerInfo)) return true;
    await Purchases.logOut().catch(() => {});
    return false;
  },

  // Dark status bar icons on the light app, light ones in the lights-off view, with the strips behind them to match.
  // Android only; iOS is unchanged.
  bars(night, color) {
    if (platform !== 'android') return;
    SystemBars.setStyle({ style: night ? 'DARK' : 'LIGHT' }).catch(() => {});
    Screen.background({ color: color || (night ? '#000000' : '#F6F5EC') }).catch(() => {});
  },

  async appUserId() {
    if (!(await ready())) return null;
    const { appUserID } = await Purchases.getAppUserID();
    return appUserID;
  },

  open(url) { if (url) Browser.open({ url, presentationStyle: 'popover' }).catch(() => {}); },

  async manage() {
    let url = platform === 'android' ? 'https://play.google.com/store/account/subscriptions' : 'https://apps.apple.com/account/subscriptions';
    try { if (await ready()) { const { customerInfo } = await Purchases.getCustomerInfo(); url = customerInfo.managementURL || url; } } catch (e) { /* keep default */ }
    Browser.open({ url }).catch(() => {});
  },

  // The OS decides whether the review sheet actually shows; the app never asks for stars itself.
  requestReview() { AppReview.requestReview().catch(() => {}); },

  // Daily reading reminder at 7 pm local time. Resolves false when the user declines notifications.
  async remind(on) {
    await LocalNotifications.cancel({ notifications: [{ id: REMIND_ID }] }).catch(() => {});
    if (!on) return true;
    if (!(await permission())) return false;
    await LocalNotifications.schedule({
      notifications: [{
        id: REMIND_ID,
        title: 'Quick VPD check',
        body: 'Log today’s temperature and humidity to keep your week in zone.',
        // Without this, Android opens its "Alarms & reminders" settings page before scheduling.
        ...(platform === 'android' ? { isExactNotification: false } : {}),
        schedule: { on: { hour: 19, minute: 0 }, allowWhileIdle: true },
      }],
    });
    return true;
  },

  // One reminder a day before the free trial ends, as promised on the paywall.
  async trialReminder(at, priceText) {
    if (!(await permission())) return false;
    await LocalNotifications.schedule({
      notifications: [{
        id: TRIAL_ID,
        title: 'Your free trial ends tomorrow',
        body: `Pro then renews at ${priceText || 'the price you chose'}. Cancel anytime in Settings. Your readings stay either way.`,
        schedule: { at: new Date(at), allowWhileIdle: true },
      }],
    });
    return true;
  },

  async shareCsv(csv) {
    const path = `vpd-readings-${new Date().toISOString().slice(0, 10)}.csv`;
    const { uri } = await Filesystem.writeFile({ path, data: csv, directory: Directory.Cache, encoding: Encoding.UTF8 });
    await Share.share({ title: 'VPD readings', files: [uri] });
  },
};
