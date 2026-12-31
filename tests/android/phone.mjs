// Drives the debug app on an emulator through adb and the WebView's own debugging port.
// Usage: node tests/android/phone.mjs <adb> <apk> <api>
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
const [adb, apk, api] = process.argv.slice(2);
const PKG = 'com.mastergrowbot.vpdcalculatorai';
const sh = (...a) => execFileSync(adb, a, { encoding: 'utf8', maxBuffer: 6e7, timeout: 120000 });
setTimeout(() => { console.log('FAIL took longer than 7 minutes'); process.exit(1); }, 4.2e5).unref();
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
fs.mkdirSync('shots', { recursive: true });
const shot = (n) => fs.writeFileSync(`shots/${api}-${n}.png`, execFileSync(adb, ['exec-out', 'screencap', '-p'], { maxBuffer: 6e7, timeout: 30000 }));
// Brightness (0 to 255) of the strips behind the status bar and the navigation bar, from the raw screen.
const strips = () => {
  const b = execFileSync(adb, ['exec-out', 'screencap'], { maxBuffer: 6e7, timeout: 30000 }), w = b.readUInt32LE(0), h = b.readUInt32LE(4), o = b.length - w * h * 4;
  const at = (x, y) => { const p = o + (y * w + x) * 4; return Math.round((b[p] + b[p + 1] + b[p + 2]) / 3); };
  return { top: at(w >> 1, 12), bottom: at(w >> 3, h - 8) };
};
const until = async (expr, ms = 12000) => { for (const end = Date.now() + ms; Date.now() < end; await wait(250)) if (await js(expr).catch(() => false)) return true; return false; };
const out = [];
const ok = (n, v, x = '') => { out.push(`${v ? 'PASS' : 'FAIL'} ${n}${v ? '' : ' ' + JSON.stringify(x)}`); console.log(out.at(-1)); };
const info = (n, v) => { out.push(`INFO ${n} ${typeof v === 'string' ? v : JSON.stringify(v)}`); console.log(out.at(-1)); };
const front = () => { try { return sh('shell', 'dumpsys activity activities').match(/(?:topResumedActivity|mResumedActivity)[^\n]*/)?.[0] || ''; } catch (e) { return ''; } };

let ws, seq = 0; const pend = new Map();
// Android can restart the activity (first start, a new font size), which leaves the old page around for a while.
// Only a page that is on screen counts.
async function attach() {
  for (let i = 0; i < 25; i++) {
    try {
      const pid = sh('shell', 'pidof', PKG).trim();
      sh('forward', 'tcp:9222', `localabstract:webview_devtools_remote_${pid}`);
      const pages = (await (await fetch('http://127.0.0.1:9222/json', { signal: AbortSignal.timeout(4000) })).json()).filter((x) => x.type === 'page');
      for (const t of pages) {
        if (ws) ws.close();
        ws = new WebSocket(t.webSocketDebuggerUrl);
        await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; setTimeout(j, 4000); });
        ws.onmessage = (m) => { const d = JSON.parse(m.data); if (pend.has(d.id)) { pend.get(d.id)(d); pend.delete(d.id); } };
        if (await js("innerHeight>0&&document.visibilityState==='visible'")) return;
      }
    } catch (e) { /* not ready yet */ }
    await wait(1500);
  }
  throw new Error('no WebView to attach to');
}
const js = async (expression) => {
  const id = ++seq; ws.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true, userGesture: true } }));
  const d = await new Promise((r, j) => { pend.set(id, r); setTimeout(() => j(new Error('timeout ' + expression.slice(0, 60))), 15000); });
  if (d.result.exceptionDetails) throw new Error(d.result.exceptionDetails.exception?.description || 'js error');
  return d.result.result.value;
};
const tap = (sel) => js(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)return false;e.click();return true})()`);
// What is on the screen right now, from Android itself: used inside the phone's own camera app.
const screen = () => {
  try { sh('shell', 'uiautomator', 'dump', '/sdcard/ui.xml'); } catch (e) { return []; }
  return [...sh('shell', 'cat', '/sdcard/ui.xml').matchAll(/<node [^>]*>/g)].map(([n]) => {
    const g = (k) => n.match(new RegExp(` ${k}="([^"]*)"`))?.[1] || '', [x1, y1, x2, y2] = (g('bounds').match(/\d+/g) || [0, 0, 0, 0]).map(Number);
    return { id: g('resource-id'), text: g('text'), desc: g('content-desc'), on: g('clickable') === 'true' && g('enabled') === 'true', x: (x1 + x2) >> 1, y: (y1 + y2) >> 1 };
  });
};
// Takes a picture in the phone's camera app: answers its first-time questions, presses the shutter, then accepts the picture.
async function takePicture() {
  const seen = [];
  for (let i = 0; i < 14 && !front().includes(PKG); i++) {
    const n = screen().filter((x) => x.on), pick = (re, k) => n.find((x) => re.test(x[k]));
    const b = pick(/(done_button|btn_done|confirm|accept)/i, 'id') || pick(/^(done|ok|accept|use photo)$/i, 'desc') || pick(/^(allow|while using the app|next|ok|got it|no thanks|no|continue|done|agree)$/i, 'text') || pick(/shutter/i, 'id') || pick(/shutter/i, 'desc');
    if (b) { seen.push(b.id.split('/').pop() || b.text || b.desc); sh('shell', 'input', 'tap', String(b.x), String(b.y)); }
    await wait(1800);
  }
  return seen;
}
const back = async () => { sh('shell', 'input', 'keyevent', 'KEYCODE_BACK'); await wait(900); };

const pid = (p) => { try { return sh('shell', 'pidof', p).trim(); } catch (e) { return ''; } };
try {
  // A phone that was just switched on restarts Google Play services once or twice, and Android closes open web-based
  // apps with it. Wait until the same Play services has been running for 40 seconds.
  for (let last = '', since = Date.now(), end = Date.now() + 150000; Date.now() < end && Date.now() - since < 40000; await wait(3000)) { const p = pid('com.google.android.gms.persistent'); if (p !== last) { last = p; since = Date.now(); } }
  sh('logcat', '-c'); sh('install', '-r', apk);
  sh('shell', 'settings put global window_animation_scale 0'); sh('shell', 'settings put secure immersive_mode_confirmations confirmed');
  sh('shell', 'monkey', '-p', PKG, '-c', 'android.intent.category.LAUNCHER', '1');
  await wait(1200); shot('1-splash'); await wait(1500); shot('1b-first-seconds'); await wait(2500); await attach();
  const engine = +(await js('navigator.userAgent.match(/Chrome\\/(\\d+)/)[1]')); console.log('WebView', engine);
  if (engine < 111) {
    await wait(1500); shot('2-update-needed');
    ok('an old phone is told what to update', (await js('document.body.innerText')).includes('Android System WebView') && !(await js('!!window.VPDNative')));
  } else {
  await until("!document.querySelector('#ob').hidden", 20000); await wait(1200); shot('2-welcome');
  info('welcome drawn at (ms)', await js("new Promise(r=>{const l=[];new PerformanceObserver(x=>l.push(...x.getEntries().map(e=>Math.round(e.startTime)))).observe({type:'largest-contentful-paint',buffered:true});setTimeout(()=>r({first:performance.getEntriesByType('paint').map(p=>Math.round(p.startTime)),largest:l}),300)})"));
  ok('native bridge says android', (await js('VPDNative.platform')) === 'android');
  ok('welcome screen shows', await js("!document.querySelector('#ob').hidden"));
  await wait(2600); shot('2b-welcome-example');
  await tap('#obTry'); await wait(700); shot('2c-example-numbers');
  ok('the example opens with its numbers', !(await js("document.querySelector('#obGo').disabled")) && (await js("document.querySelector('#os-rh').value")) === '72');
  await back();
  ok('Back steps back inside the welcome', (await js("!document.querySelector('#obBack')")) && front().includes(PKG), front());

  // The button opens the phone's own camera with no permission question, and the picture comes back into the app.
  await tap('#obGo'); await wait(3500); const cam = front(); shot('2d-camera');
  ok('the photo button opens the camera app, not a file list', !cam.includes(PKG) && !/documentsui|permissioncontroller/i.test(cam), cam);
  // Someone who checks another app and comes back by the icon must find the camera still waiting. Google's checkout sits
  // on top of the app in the same way, and buyers leave it to approve the payment in their bank app.
  const icon = () => sh('shell', `am start -a android.intent.action.MAIN -c android.intent.category.LAUNCHER -n ${PKG}/.MainActivity -f 0x10200000`);
  sh('shell', 'input', 'keyevent', 'KEYCODE_HOME'); await wait(1500); const away = front(); icon(); await wait(2500); const again = front();
  ok('leaving for another app and coming back keeps the camera open', !!cam && !cam.includes(PKG) && away !== cam && again.match(/ (\S+\/\S+)/)?.[1] === cam.match(/ (\S+\/\S+)/)?.[1], { cam, away, again });
  const steps = await takePicture(); info('camera steps', steps); await wait(1500); shot('2e-after-photo');
  if (front().includes(PKG)) {
    ok('the picture is shown in the app', await until("(()=>{const i=document.querySelector('.sncam img');return!!i&&i.naturalWidth>100&&i.naturalWidth<=1280&&i.src.startsWith('data:image/jpeg')})()"));
    ok('without the AI, typing takes over', await until("!!document.querySelector('#os-air')", 25000), await js("document.querySelector('#ob').innerText"));
    await wait(400); shot('2f-type-instead');
  } else { ok('the camera app returns to the app', false, { front: front(), steps, screen: screen().filter((x) => x.on).slice(0, 12) }); for (let i = 0; i < 4 && !front().includes(PKG); i++) await back(); sh('shell', 'monkey', '-p', PKG, '-c', 'android.intent.category.LAUNCHER', '1'); await wait(1500); }

  // The plans, as a new grower sees them (no Google account here, so the store itself can't answer).
  const now = Date.now(), H = 36e5, r = (id, h, rh, room = 'r1') => ({ id, at: now - h * H, room, air: 25, leaf: 24, rh });
  const state = (pro) => ({ v: 1, unitF: true, onboarded: true, pro, stage: 'flower', toolSub: 'map', leafMode: 'measured', base: { air: 25, leaf: 24, rh: 55, ppfd: null, hours: null }, cand: { air: 25, leaf: 24, rh: 55, ppfd: null, hours: null }, baseKind: 'measured', baseAt: now, rooms: [{ id: 'r1', name: '4x4 Tent' }, { id: 'r2', name: 'Veg Tent' }], room: 'r1', rows: [r('a', 1, 55), r('b', 25, 58), r('c', 50, 52), r('d', 2, 65, 'r2')] });
  const seed = async (pro) => { await js(`localStorage.setItem('vpd-calculator-ai.v1',${JSON.stringify(JSON.stringify(state(pro)))});setTimeout(()=>location.reload(),50);1`); await wait(3500); };
  await seed(false); await js("new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))"); await wait(1500); shot('3-plans');
  const pace = "new Promise(r=>{let n=0;const s=performance.now(),f=()=>{n++;performance.now()-s<2000?requestAnimationFrame(f):r({fps:Math.round(n/2),paint:performance.getEntriesByType('paint').map(p=>p.name+' '+Math.round(p.startTime))})};f()})";
  info('plans pace', await js(pace));
  ok('plans show and name Google Play', (await js("(document.querySelector('.pw')||{}).textContent||''")).includes('Billed through Google Play'));
  await seed(true); await wait(500); shot('4-home'); info('home pace', await js(pace));
  const box = await js(`(()=>{const t=document.querySelector('.top b').getBoundingClientRect(),n=document.querySelector('#tabs button').getBoundingClientRect(),s=getComputedStyle(document.documentElement);return{titleTop:t.top,tabsBottom:n.bottom,h:innerHeight,top:s.getPropertyValue('--safe-area-inset-top'),bottom:s.getPropertyValue('--safe-area-inset-bottom'),wide:document.documentElement.scrollWidth>innerWidth}})()`);
  console.log('layout', JSON.stringify(box)); ok('no sideways scroll', !box.wide, box); ok('tab bar is on screen', box.tabsBottom <= box.h + 1, box);

  const day = strips(); ok('light view: light strips', day.top > 200 && day.bottom > 200, day);

  await tap('#tabs button[data-arg=history]'); await wait(1500); shot('5-history');
  await tap('.hrb'); await wait(400);
  await js("(()=>{const e=document.querySelector('[data-note]');e.scrollIntoView({block:'center'});e.focus();return 1})()"); await wait(300);
  sh('shell', 'input', 'text', 'Fan%son%shigh'); await wait(900); shot('6-note-keyboard');
  const f = await js("(()=>{const e=document.querySelector('[data-note]'),r=e.getBoundingClientRect(),t=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return{top:r.top,bottom:r.bottom,h:innerHeight,seen:t===e,tabs:getComputedStyle(document.querySelector('#tabs')).display}})()");
  ok('the note stays in view above the keyboard', f.seen && f.top >= 0 && f.bottom <= f.h && f.tabs === 'none', f);
  const typed = await js("document.querySelector('[data-note]').value"); info('typed', typed); // the keyboard may autocorrect
  await back(); await wait(300);
  await js('document.activeElement&&document.activeElement.blur()'); await wait(300);
  ok('the tab bar returns after typing', (await js("getComputedStyle(document.querySelector('#tabs')).display")) !== 'none');
  ok('a typed note is saved', (await js("JSON.parse(localStorage.getItem('vpd-calculator-ai.v1')).rows.some(r=>r.note===" + JSON.stringify(typed) + ')')) && typed.length > 5, typed);
  await tap('#setBtn'); await wait(500); shot('7-settings');
  if (+api >= 33) sh('shell', 'pm', 'grant', PKG, 'android.permission.POST_NOTIFICATIONS');
  await tap('#sw-remind'); await wait(2500);
  ok('turning on the reminder opens no phone settings page', front().includes(PKG), front());
  ok('the daily reminder is scheduled', sh('shell', 'dumpsys alarm').includes(PKG) && (await js("document.querySelector('#sw-remind').getAttribute('aria-checked')")) === 'true');
  await back(); ok('Back leaves settings', await js("!document.querySelector('#h-set')"));
  await back(); ok('Back returns to the calculator', await js("!!document.querySelector('#h-calc')"));
  await tap('#nightBtn'); await wait(1000); shot('8-lights-off');
  const dark = strips(); ok('lights-off view: no bright strips', dark.top < 40 && dark.bottom < 40, dark);
  await tap('#nightBtn'); await wait(1000); const lit = strips(); ok('strips return to light', lit.top > 200 && lit.bottom > 200, lit);
  await back(); await wait(1200); ok('Back on the main screen leaves the app', !front().includes(PKG), front());
  sh('shell', 'monkey', '-p', PKG, '-c', 'android.intent.category.LAUNCHER', '1'); await wait(2500);
  ok('coming back keeps the readings', (await js("JSON.parse(localStorage.getItem('vpd-calculator-ai.v1')).rows.length")) === 4);
  // The icon and a tapped reminder (NEW_TASK, CLEAR_TOP, SINGLE_TOP) both return to the open screen instead of starting a second one.
  await js('window.__same=1'); sh('shell', 'input', 'keyevent', 'KEYCODE_HOME'); await wait(1000);
  sh('shell', `am start -a android.intent.action.MAIN -c android.intent.category.LAUNCHER -n ${PKG}/.MainActivity -f 0x10200000`); await wait(1500);
  const viaIcon = await js('window.__same===1'); sh('shell', `am start -n ${PKG}/.MainActivity -f 0x34000000`); await wait(1500);
  const viaReminder = await js('window.__same===1'), copies = (sh('shell', 'dumpsys activity activities').match(new RegExp('Hist +#\\d+: ActivityRecord\\{[^\\n]*' + PKG.replace(/\./g, '\\.') + '/\\.MainActivity', 'g')) || []).length;
  ok('the icon and a reminder return to the same screen', viaIcon && viaReminder && copies === 1, { viaIcon, viaReminder, copies });
  // A new font size restarts the activity: the app has to come back drawn, with its readings.
  sh('shell', 'settings put system font_scale 1.15'); await wait(4000); await attach(); shot('11-after-restart');
  ok('a restarted screen is not blank', (await until("!!document.querySelector('#h-calc')&&document.querySelector('#h-calc').getBoundingClientRect().height>0")) && (await js("JSON.parse(localStorage.getItem('vpd-calculator-ai.v1')).rows.length")) === 4);
  sh('shell', 'settings put system font_scale 1.0'); await wait(4000); await attach();
  sh('shell', 'cmd uimode night yes'); await wait(1500); shot('9-phone-dark-mode'); sh('shell', 'cmd uimode night no');
  sh('shell', 'input', 'keyevent', 'KEYCODE_HOME'); await wait(1200); sh('shell', 'input swipe 540 2000 540 500 250'); await wait(1800); shot('10-app-drawer');
  }
} catch (e) { ok('run finished', false, String(e && e.stack || e).slice(0, 600)); try { shot('error'); } catch (x) { /* no screen */ } }
const crash = sh('logcat', '-d').split('\n').filter((l) => /FATAL EXCEPTION|ANR in/.test(l) || (/AndroidRuntime/.test(l) && l.includes(PKG)));
ok('no crashes', !crash.length, crash.slice(0, 8));
fs.writeFileSync('shots/log-errors.txt', sh('logcat', '-d').split('\n').filter((l) => /Capacitor|chromium|AndroidRuntime/.test(l) || l.includes(PKG) || /lowmemorykiller|lmkd|libc +:|DEBUG +:|am_kill|am_proc_died|installPackage|Force stopping/i.test(l)).slice(-600).join('\n'));
fs.writeFileSync('shots/result.txt', out.join('\n') + '\n');
process.exit(out.some((l) => l.startsWith('FAIL')) ? 1 : 0);
