// Test only: .github/workflows/iphone-check.yml adds this file to the simulator build. It is never in the shipped app.
// It uses the real app inside the iPhone's own web view and prints PASS, FAIL and SHOT lines for the workflow to read.
(async () => {
  const KEY = 'vpd-calculator-ai.v1', PH = 'selftest', $ = (s) => document.querySelector(s), wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const say = (t) => console.log('SELFTEST ' + t), ok = (n, v, x = '') => say((v ? 'PASS ' : 'FAIL ') + n + (v ? '' : ' ' + JSON.stringify(x).slice(0, 300)));
  const until = async (f, ms = 12000) => { for (const end = Date.now() + ms; Date.now() < end; await wait(150)) { try { if (f()) return true; } catch (e) { /* not yet */ } } return false; };
  const shot = async (n) => { await wait(900); say('SHOT ' + n); await wait(2600); };
  const seen = [], look = (n) => { const t = document.body.innerText; seen.push(n); ok(n + ': no other phone or store named', !/android|google/i.test(t), (t.match(/.{30}(android|google).{30}/i) || [])[0]); ok(n + ': fits the width', document.documentElement.scrollWidth <= innerWidth + 1, [document.documentElement.scrollWidth, innerWidth]); return t; };
  const tap = async (s) => { const e = $(s); if (!e) { ok('button ' + s, false); return; } e.click(); await wait(650); };
  addEventListener('error', (e) => ok('no script errors', false, e.message)); addEventListener('unhandledrejection', (e) => ok('no script errors', false, String(e.reason && e.reason.message || e.reason)));
  // A made-up server reply, so the check never calls the paid AI.
  const real = window.fetch; let sent = null;
  window.fetch = (u, o) => /\/ai\/scan$/.test(String(u)) ? (sent = JSON.parse(o.body), wait(900).then(() => new Response(JSON.stringify({ ok: true, reading: { status: 'ok', air: 26.1111, rh: 72, unit: 'F', check: [], span: { airLo: 20, airHi: 27, rhLo: 51, rhHi: 83 } } })))) : /\/ai\//.test(String(u)) ? Promise.reject(new Error('blocked in the check')) : real(u, o);
  const photo = () => new Promise((r) => { const c = document.createElement('canvas'); c.width = 3024; c.height = 4032; const x = c.getContext('2d'); x.fillStyle = '#ccd6c0'; x.fillRect(0, 0, 3024, 4032); x.fillStyle = '#111'; x.font = '900px Arial'; x.fillText('79', 900, 1700); x.fillText('72', 900, 3000); c.toBlob((b) => r(new File([b], 'IMG_0001.jpg', { type: 'image/jpeg' })), 'image/jpeg', .9); });
  // Taps the real photo button; the check then hands over the picture the camera would have returned.
  const give = async () => { $('#cam').click = () => {}; await tap($('#ob').hidden ? '#p-snap' : '#obGo'); const d = new DataTransfer(); d.items.add(await photo()); $('#cam').files = d.files; $('#cam').dispatchEvent(new Event('change', { bubbles: true })); };
  try {
    await until(() => window.VPDNative && $('#ob')); await wait(1500);
    VPDNative.appUserId = () => Promise.resolve('user-test-1');
    if (!localStorage.getItem(PH)) {
      ok('the phone side answers as an iPhone', VPDNative.platform === 'ios', VPDNative.platform); ok('welcome shows', !$('#ob').hidden);
      await wait(2500); const t = look('welcome'); ok('welcome words', /Snap it\. Get the fix\./.test(t) && /Snap my thermometer/.test(t)); await shot('1-welcome');
      await give(); ok('a photo is read', await until(() => $('#os-air') && $('#os-air').value === '79' && $('#os-rh').value === '72'), $('#ob').innerText);
      ok('the photo was made smaller and is a JPEG', !!sent && sent.image.startsWith('/9j/') && sent.image.length < 870000, sent && sent.image.length); look('photo result'); await shot('2-photo-read');
      await tap('#obGo'); await tap('#obs-flower'); look('stage'); await shot('3-stage'); await tap('#obGo'); await wait(1500); ok('says too humid', /Too humid for flower/.test(look('answer')) || /humid/i.test($('#obH').innerText), $('#obH').innerText); await shot('4-answer');
      await tap('#obGo'); await wait(1600); ok('lights-off answer', /Lights off/.test($('#obH').innerText), $('#obH').innerText); look('lights off'); await shot('5-lights-off');
      await tap('#obGo'); await tap('#obg-mold'); look('goal'); await tap('#obGo'); await tap('#gr-fan'); await tap('#gr-dehum'); look('gear'); await shot('6-gear'); await tap('#obGo'); await wait(900); look('plan'); await shot('7-plan');
      await tap('#obGo'); ok('plans open', await until(() => $('.pw #buyBtn'))); await wait(1600); const p = look('plans');
      ok('plans promise only what exists', /notes, and offline storage/.test(p) && /Every tent side by side/.test(p) && /Billed through Apple/.test(p) && !/reminder before your trial/i.test(p), p); ok('terms, privacy and restore are there', !!$('#ptrm') && !!$('#pprv') && !!$('#prst')); await shot('8-plans');
      const H = 36e5, n = Date.now(), r = (id, h, room, air, rh, stage) => ({ id, at: n - h * H, room, air, leaf: null, rh, ...(stage ? { stage } : {}) });
      const st = JSON.parse(localStorage.getItem(KEY)); Object.assign(st, { pro: true, onboarded: true, stage: 'flower', rooms: [{ id: 'r1', name: '4x4 Tent' }, { id: 'r2', name: 'Veg room' }, { id: 'r3', name: 'Greenhouse' }], room: 'r1', rows: [r('a', 1, 'r1', 26, 55, 'flower'), r('b', 2, 'r2', 25, 70, 'veg'), r('c', 2, 'r3', 25, 85, 'veg'), ...Array.from({ length: 80 }, (_, i) => r('o' + i, 26 + i * 8, 'r1', 25, 50 + i % 20))] });
      VPDNative.entitled = () => Promise.resolve(true); localStorage.setItem(KEY, JSON.stringify(st)); localStorage.setItem(PH, '2'); await window.Capacitor.Plugins.Preferences.set({ key: KEY, value: JSON.stringify(st) }); say('RELAUNCH'); return;
    }
    // Second start: a paying grower with three spaces and 83 readings.
    await until(() => $('#tabs button')); await wait(900);
    if ($('#scrim .pw')) { const st = JSON.parse(localStorage.getItem(KEY)); say('INFO the store has no purchase here, so Pro is switched on for the check'); window.dispatchEvent(new CustomEvent('vpd-pro', { detail: true })); await wait(900); if ($('#scrim .pw')) await tap('#payClose'); void st; }
    look('calculator'); await shot('9-calculator');
    await tap('#tabs button[data-arg=history]'); await wait(900); const t = look('history'); ok('all three spaces are compared', document.querySelectorAll('#rc .rcc').length === 3 && /Greenhouse is furthest from its zone\. Latest reading in each room, taken 1 hour apart/.test(t), $('#rc') && $('#rc').innerText);
    ok('a veg room is judged by the veg zone', /Veg zone 0\.8 to 1\.2/.test($('#rc .rcc:nth-child(2)').innerText) && /In zone/.test($('#rc .rcc:nth-child(2)').innerText), $('#rc .rcc:nth-child(2)').innerText);
    ok('more than 60 readings are kept', JSON.parse(localStorage.getItem(KEY)).rows.length === 83, JSON.parse(localStorage.getItem(KEY)).rows.length); await shot('10-history');
    await tap('.hrb'); const nt = $('[data-note]'); ok('a reading has a note field', !!nt); if (nt) { nt.focus(); nt.value = 'Fan up one step'; nt.dispatchEvent(new Event('input', { bubbles: true })); nt.dispatchEvent(new Event('change', { bubbles: true })); nt.blur(); await wait(700); ok('the note is saved', JSON.parse(localStorage.getItem(KEY)).rows.some((x) => x.note === 'Fan up one step')); nt.isConnected && nt.scrollIntoView({ block: 'center' }); } await shot('11-note');
    await tap('#tabs button[data-arg=tools]'); await wait(900); look('chart'); await shot('12-chart');
    const lb = [...document.querySelectorAll('[data-act=tool]')].find((b) => /light/i.test(b.dataset.arg)); if (lb) { lb.click(); await wait(900); look('light'); await shot('13-light'); }
    await tap('#tabs button[data-arg=calculate]'); await tap('#nightBtn'); await wait(700); look('lights-off view'); await shot('14-dark-view'); await tap('#nightBtn');
    await give(); ok('a photo works from inside the app', await until(() => $('#e-air') && $('#e-air').value === '79'), $('#view').innerText.slice(0, 200)); await shot('15-photo-in-app'); await tap('#saveBtn'); await wait(1300); ok('the reading is saved', JSON.parse(localStorage.getItem(KEY)).rows.length === 84 && JSON.parse(localStorage.getItem(KEY)).rows[0].stage === 'flower');
    await tap('#tabs button[data-arg=history]'); await tap('#setBtn'); look('settings'); await shot('16-settings');
    let csv = ''; VPDNative.shareCsv = (x) => { csv = x; return Promise.resolve(); }; await tap('#exp'); ok('the export has every reading and the note', csv.split('\n').length === 85 && csv.includes('Fan up one step'), csv.split('\n').length);
    ok('screens looked at: ' + seen.length, seen.length >= 6);
  } catch (e) { ok('run finished', false, String(e && e.stack || e)); }
  say('DONE');
})();
