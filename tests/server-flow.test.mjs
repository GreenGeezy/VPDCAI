// End-to-end tests of the Convex HTTP endpoints (convex/http.ts + convex/ai.ts) without a deployment:
// the real handler code runs against an in-memory database, with RevenueCat and OpenRouter mocked.
// Run: npm test
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vpd-convex-'));
fs.mkdirSync(path.join(tmp, 'lib'));
fs.mkdirSync(path.join(tmp, '_generated'));
for (const f of ['insight.ts', 'scan.ts']) fs.copyFileSync(path.join(root, 'convex/lib', f), path.join(tmp, 'lib', f));
const rewrite = (s) => s
  .replace('from "convex/server"', 'from "./_generated/convex-server.mjs"')
  .replace('from "convex/values"', 'from "./_generated/convex-values.mjs"')
  .replace('from "./_generated/server"', 'from "./_generated/server.mjs"')
  .replace('from "./_generated/api"', 'from "./_generated/api.mjs"')
  .replace('from "./lib/insight"', 'from "./lib/insight.ts"')
  .replace('from "./lib/scan"', 'from "./lib/scan.ts"');
for (const f of ['http.ts', 'ai.ts']) fs.writeFileSync(path.join(tmp, f), rewrite(fs.readFileSync(path.join(root, 'convex', f), 'utf8')));
const stub = {
  'server.mjs': 'export const httpAction = (fn) => fn; export const internalMutation = (d) => d; export const internalQuery = (d) => d;',
  'api.mjs': "export const internal = { ai: { reserve: 'reserve', settle: 'settle', report: 'report' } };",
  'convex-server.mjs': 'export function httpRouter() { const routes = []; return { routes, route(r) { routes.push(r); } }; }',
  'convex-values.mjs': 'const any = () => ({}); export const v = new Proxy({}, { get: () => any });',
};
for (const [f, s] of Object.entries(stub)) fs.writeFileSync(path.join(tmp, '_generated', f), s);

const ai = await import(pathToFileURL(path.join(tmp, 'ai.ts')).href);
const http = (await import(pathToFileURL(path.join(tmp, 'http.ts')).href)).default;
const route = (p, m) => http.routes.find((r) => r.path === p && r.method === m).handler;

// ---- in-memory Convex database ----
function makeDb() {
  const tables = {}, byId = new Map();
  let n = 0;
  const INDEX = { by_idem: ['idem'], by_user_at: ['userKey', 'at'], by_at: ['at'], by_month: ['month'], by_status_at: ['status', 'at'] };
  return {
    tables,
    query(t) {
      const rows = () => tables[t] || [];
      return {
        withIndex(name, build) {
          const conds = [];
          const q = { eq: (f, v) => (conds.push((d) => d[f] === v), q), gt: (f, v) => (conds.push((d) => d[f] > v), q), lt: (f, v) => (conds.push((d) => d[f] < v), q) };
          build(q);
          const field = INDEX[name].at(-1);
          const list = () => rows().filter((d) => conds.every((c) => c(d))).sort((a, b) => (a[field] > b[field] ? 1 : -1));
          return {
            unique: async () => { const l = list(); if (l.length > 1) throw new Error('not unique'); return l[0] ?? null; },
            collect: async () => list(),
            take: async (k) => list().slice(0, k),
          };
        },
      };
    },
    async insert(t, doc) { const _id = `${t}:${++n}`; const d = { _id, ...doc }; (tables[t] ||= []).push(d); byId.set(_id, d); return _id; },
    async get(id) { return byId.get(id) ?? null; },
    async delete(id) { const d = byId.get(id); byId.delete(id); for (const t of Object.values(tables)) { const i = t.indexOf(d); if (i >= 0) t.splice(i, 1); } },
    async patch(id, fields) { const d = byId.get(id); for (const [k, v] of Object.entries(fields)) { if (v === undefined) delete d[k]; else d[k] = v; } },
  };
}

let db, calls, orReplies, rcActive;
const ctx = { runMutation: (ref, args) => ai[ref].handler({ db }, args) };
const ENV = { AI_ENABLED: 'true', OPENROUTER_API_KEY: 'test-openrouter', REVENUECAT_SECRET_KEY: 'test-revenuecat', ALERT_WEBHOOK_URL: 'https://hooks.example/alert' };
const reply = (out, cost = 0.00012, model = 'anthropic/claude-haiku-5.5') =>
  ({ model, choices: [{ message: { content: typeof out === 'string' ? out : JSON.stringify(out) } }], usage: { cost } });
const GOOD = { factIds: ['F2', 'F1'], observationType: 'moved_into_zone', followUpId: 'check_after_change', uncertaintyFlag: true };

beforeEach(() => {
  db = makeDb();
  calls = { rc: 0, or: [], hook: 0 };
  orReplies = [];
  rcActive = true;
  for (const k of Object.keys(process.env)) if (/^(AI_|OPENROUTER_|REVENUECAT_|ALERT_|PRO_)/.test(k)) delete process.env[k];
  Object.assign(process.env, ENV);
  globalThis.fetch = async (url, init = {}) => {
    const u = String(url);
    if (u.startsWith('https://api.revenuecat.com/')) {
      calls.rc++;
      assert.equal(init.headers.Authorization, 'Bearer test-revenuecat');
      const exp = new Date(Date.now() + (rcActive ? 86400000 : -86400000)).toISOString();
      return Response.json({ subscriber: { entitlements: { vpd_pro: { expires_date: exp } } } });
    }
    if (u === 'https://openrouter.ai/api/v1/chat/completions') {
      calls.or.push(JSON.parse(init.body));
      const r = orReplies.shift() ?? reply(GOOD);
      return r instanceof Response ? r : Response.json(r);
    }
    if (u === 'https://hooks.example/alert') { calls.hook++; return new Response('ok'); }
    throw new Error('unexpected fetch ' + u);
  };
});

const facts = [
  { id: 'F1', metric: 'rh_pct', before: 55, after: 62 },
  { id: 'F2', metric: 'leaf_vpd_kpa', before: 1.31, after: 1.08 },
  { id: 'F3', metric: 'air_temp_c', before: 25, after: 25 },
  { id: 'F4', metric: 'leaf_temp_c', before: null, after: null },
  { id: 'F5', metric: 'days_between', value: 1.2 },
  { id: 'F6', metric: 'target_zone_kpa', min: 0.8, max: 1.2 },
];
let seq = 0;
const post = async (body, origin = 'capacitor://localhost') => {
  const res = await route('/ai/insight', 'POST')(ctx, new Request('https://x.convex.site/ai/insight', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Origin: origin },
    body: JSON.stringify({ v: 1, task: 'explain_pair', facts, appUserId: '$RCAnonymousID:0123456789abcdef', idem: `idem-${Date.now()}-${++seq}`, ...body }),
  }));
  return { status: res.status, body: await res.json(), headers: res.headers };
};

test('a Pro customer gets a validated insight, and spend is recorded', async () => {
  const r = await post({});
  assert.equal(r.status, 200);
  assert.deepEqual(r.body, { ok: true, out: GOOD });
  assert.equal(calls.rc, 1);
  assert.equal(calls.or.length, 1);
  assert.equal(r.headers.get('access-control-allow-origin'), 'capacitor://localhost');
  const [usage] = db.tables.aiUsage;
  assert.equal(usage.status, 'done');
  assert.equal(usage.costUsd, 0.00012);
  assert.notEqual(usage.userKey, '$RCAnonymousID:0123456789abcdef', 'customer ID is stored hashed');
  const [budget] = db.tables.aiBudget;
  assert.equal(budget.reservedUsd, 0, 'reserve released after settling');
  assert.equal(budget.spentUsd, 0.00012);
});

test('what reaches OpenRouter: numbers and fact IDs only, zero retention, pinned providers', async () => {
  await post({});
  const sent = calls.or[0];
  const text = JSON.stringify(sent);
  assert.equal(text.includes('RCAnonymousID'), false);
  assert.equal(text.includes('idem-'), false);
  assert.equal(sent.model, 'anthropic/claude-haiku-5.5');
  assert.equal(sent.provider.zdr, true);
  assert.equal(sent.provider.data_collection, 'deny');
  assert.deepEqual(sent.provider.only, ['amazon-bedrock', 'google-vertex']);
});

test('no Pro means no model call', async () => {
  rcActive = false;
  const r = await post({});
  assert.equal(r.status, 403);
  assert.equal(r.body.error, 'not_pro');
  assert.equal(calls.or.length, 0);
});

test('kill switch stops everything before any outside call', async () => {
  process.env.AI_ENABLED = 'false';
  const r = await post({});
  assert.equal(r.status, 503);
  assert.equal(r.body.error, 'disabled');
  assert.equal(calls.rc + calls.or.length, 0);
});

test('bad payloads are refused before RevenueCat or OpenRouter', async () => {
  const r = await post({ facts: [...facts, { id: 'F7', metric: 'notes', value: 1 }] });
  assert.equal(r.status, 400);
  assert.equal(calls.rc + calls.or.length, 0);
});

test('eight insights per rolling week, then quota', async () => {
  for (let i = 0; i < 8; i++) assert.equal((await post({})).status, 200);
  const r = await post({});
  assert.equal(r.status, 429);
  assert.equal(r.body.error, 'quota');
  assert.equal(calls.or.length, 8);
});

test('a retried request returns the stored answer without a second model call', async () => {
  const a = await post({ idem: 'same-request-01' });
  const b = await post({ idem: 'same-request-01' });
  assert.equal(b.status, 200);
  assert.deepEqual(b.body, a.body);
  assert.equal(calls.or.length, 1);
});

test('bad JSON from the first model falls back to the second, and both costs count', async () => {
  orReplies = [reply('Sure! Humidity went up.', 0.0001), reply(GOOD, 0.0002, 'openai/gpt-6-luna')];
  const r = await post({});
  assert.equal(r.status, 200);
  assert.deepEqual(calls.or.map((b) => b.model), ['anthropic/claude-haiku-5.5', 'openai/gpt-6-luna']);
  assert.deepEqual(calls.or[1].provider.only, ['azure']);
  assert.ok(Math.abs(db.tables.aiBudget[0].spentUsd - 0.0003) < 1e-12);
  assert.equal(db.tables.aiUsage[0].model, 'openai/gpt-6-luna');
});

test('when every model fails the app gets an error, and it does not use up the weekly limit', async () => {
  orReplies = [new Response('upstream', { status: 502 }), reply({ factIds: ['F9'], observationType: 'x', followUpId: 'y', uncertaintyFlag: 1 }, 0.0001)];
  const r = await post({});
  assert.equal(r.status, 502);
  assert.equal(r.body.error, 'provider');
  assert.equal(db.tables.aiUsage[0].status, 'failed');
  for (let i = 0; i < 8; i++) assert.equal((await post({})).status, 200, 'still 8 left');
});

test('false zone claims from the model are corrected before they reach the phone', async () => {
  orReplies = [reply({ ...GOOD, observationType: 'moved_out_of_zone' })];
  const r = await post({});
  assert.equal(r.body.out.observationType, 'largest_change');
});

test('the monthly ceiling blocks new calls once reserves would pass it', async () => {
  process.env.AI_MONTHLY_CAP_USD = '0.005'; // below one request's worst-case reserve for two models
  const r = await post({});
  assert.equal(r.status, 503);
  assert.equal(r.body.error, 'unavailable');
  assert.equal(calls.or.length, 0);
});

test('crossing a spend alert level posts one alert', async () => {
  process.env.AI_ALERT_USD = '0.0002';
  await post({});
  assert.equal(calls.hook, 0);
  await post({});
  assert.equal(calls.hook, 1);
  await post({});
  assert.equal(calls.hook, 1, 'only once per level');
});

test('other web origins get no CORS grant', async () => {
  const r = await post({}, 'https://evil.example');
  assert.equal(r.headers.get('access-control-allow-origin'), null);
});

test('reports keep only the reason and enum choices', async () => {
  const res = await route('/ai/report', 'POST')(ctx, new Request('https://x.convex.site/ai/report', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ v: 1, reason: 'mislead', out: { ...GOOD, factIds: ['F2', 'my tent'], extra: 'free text' } }),
  }));
  assert.equal(res.status, 200);
  const [rep] = db.tables.aiReports;
  assert.equal(rep.reason, 'mislead');
  assert.deepEqual(rep.out.factIds, ['F2']);
  assert.equal(JSON.stringify(rep).includes('free text'), false);
  const bad = await route('/ai/report', 'POST')(ctx, new Request('https://x.convex.site/ai/report', { method: 'POST', body: '{"v":1,"reason":"<script>"}' }));
  assert.equal(bad.status, 400);
});

test('hourly cleanup closes crashed requests and deletes old rows', async () => {
  const now = Date.now(), DAY = 86_400_000, month = new Date(now).toISOString().slice(0, 7);
  await db.insert('aiBudget', { month, reservedUsd: 0.008, spentUsd: 0.1, calls: 2, alertedUsd: 0 });
  await db.insert('aiUsage', { userKey: 'u1', idem: 'crashed-0001', at: now - 20 * 60_000, month, task: 'explain_pair', status: 'pending', reservedUsd: 0.004 });
  await db.insert('aiUsage', { userKey: 'u1', idem: 'running-0001', at: now - 60_000, month, task: 'explain_pair', status: 'pending', reservedUsd: 0.004 });
  await db.insert('aiUsage', { userKey: 'u1', idem: 'ancient-0001', at: now - 40 * DAY, month: '2020-01', task: 'explain_pair', status: 'done', reservedUsd: 0.004, costUsd: 0.0001 });
  await db.insert('aiReports', { at: now - 200 * DAY, reason: 'wrong' });
  await db.insert('aiReports', { at: now - DAY, reason: 'other' });
  const r = await ai.cleanup.handler({ db }, {});
  assert.deepEqual(r, { closed: 1, deleted: 2 });
  const rows = Object.fromEntries(db.tables.aiUsage.map((x) => [x.idem, x]));
  assert.equal(rows['crashed-0001'].status, 'timeout');
  assert.equal(rows['running-0001'].status, 'pending', 'a request still inside its window is left alone');
  assert.equal(rows['ancient-0001'], undefined);
  assert.equal(db.tables.aiReports.length, 1);
  const b = db.tables.aiBudget[0];
  assert.ok(Math.abs(b.spentUsd - 0.104) < 1e-9 && Math.abs(b.reservedUsd - 0.004) < 1e-9, 'the crashed reserve moves to spent');
});

// ---- photo reading ----
const JPEG = '/9j/' + 'A'.repeat(400);
const READ = { status: 'ok', temperature: 79, temperatureUnit: 'F', humidity: 72 };
const scan = async (body = {}) => {
  const res = await route('/ai/scan', 'POST')(ctx, new Request('https://x.convex.site/ai/scan', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://localhost' },
    body: JSON.stringify({ v: 1, image: JPEG, unit: 'F', appUserId: '$RCAnonymousID:0123456789abcdef', idem: `scan-${Date.now()}-${++seq}`, ...body }),
  }));
  return { status: res.status, body: await res.json() };
};

test('a new grower gets a free photo reading, and nothing about it is stored', async () => {
  rcActive = false; orReplies = [reply(READ, 0.0023, 'openai/gpt-6.1-terra')];
  const r = await scan();
  assert.deepEqual(r.body.reading.check, []);
  assert.equal(r.status, 200);
  assert.equal(r.body.reading.status, 'ok');
  assert.equal(r.body.reading.rh, 72);
  assert.ok(Math.abs(r.body.reading.air - 26.111) < 0.01);
  assert.deepEqual(calls.or.map((b) => b.model), ['openai/gpt-6.1-terra'], 'one strong model reads the photo');
  const sent = calls.or[0];
  assert.equal(sent.provider.zdr, true);
  assert.equal(sent.provider.data_collection, 'deny');
  assert.deepEqual(sent.provider.only, ['azure']);
  assert.equal(JSON.stringify(sent).includes('RCAnonymousID'), false);
  const [u] = db.tables.aiUsage;
  assert.ok(Math.abs(u.costUsd - 0.0023) < 1e-9, 'the reading is counted');
  assert.equal(u.out, undefined);
  assert.equal(JSON.stringify(db.tables).includes('/9j/'), false, 'the photo is never stored');
  assert.equal(JSON.stringify(db.tables).includes('26.1'), false, 'the reading is never stored');
});

test('free photo readings stop after three, and Pro keeps its own allowance', async () => {
  rcActive = false;
  for (let i = 0; i < 3; i++) { orReplies = [reply(READ)]; assert.equal((await scan()).status, 200); }
  const r = await scan();
  assert.deepEqual([r.status, r.body.error], [403, 'not_pro']);
  assert.equal(calls.or.length, 3, 'no model call once the free ones are used');
  rcActive = true; process.env.AI_SCAN_WEEKLY_PRO = '5';
  for (let i = 0; i < 2; i++) { orReplies = [reply(READ)]; assert.equal((await scan()).status, 200); }
  assert.deepEqual([(await scan()).body.error], ['quota']);
  assert.equal((await post({})).status, 200, 'photo readings never use up the weekly insights');
});

test('free readings can only use their own share of the budget and of each hour', async () => {
  rcActive = false; process.env.AI_SCAN_FREE_CAP_USD = '0.009';
  orReplies = [reply('sorry', 0.003), reply(READ, 0.002)]; assert.equal((await scan()).status, 200);
  assert.equal((await scan({ appUserId: '$RCAnonymousID:other-person' })).body.error, 'unavailable');
  rcActive = true; assert.equal((await post({})).status, 200, 'subscribers still get answers');
  rcActive = false; process.env.AI_SCAN_FREE_CAP_USD = '3'; process.env.AI_SCAN_FREE_PER_HOUR = '1';
  assert.equal((await scan({ appUserId: '$RCAnonymousID:third-person' })).body.error, 'busy');
});

test('bad photo requests are refused before any model call', async () => {
  for (const bad of [{ image: 'iVBORw0KGgo' + 'A'.repeat(400) }, { image: '/9j/<script>' + 'A'.repeat(300) }, { image: 7 }, { unit: 'K' }, { v: 2 }, { appUserId: 'x' }]) assert.equal((await scan(bad)).status, 400);
  assert.equal((await scan({ image: '/9j/' + 'A'.repeat(1_000_000) })).status, 400);
  assert.equal(calls.or.length, 0);
});

test('the backup only reads when the first model gives nothing usable, and its numbers are marked', async () => {
  orReplies = [reply({ ...READ, temperatureLow: 65, temperatureHigh: 82, humidityLow: 48, humidityHigh: 86 })];
  let g = (await scan()).body.reading;
  assert.deepEqual([g.rh, g.check, g.span.rhLo, g.span.rhHi, calls.or.length], [72, [], 48, 86, 1]);
  orReplies = [reply('sorry'), reply(READ, 0.0002, 'anthropic/claude-haiku-5.5')];
  g = (await scan()).body.reading;
  assert.deepEqual([g.rh, g.check, calls.or.length], [72, ['air', 'rh'], 3]);
  orReplies = [reply({ ...READ, humidity: null, status: 'partial' })];
  g = (await scan()).body.reading;
  assert.deepEqual([g.status, g.rh, g.check], ['partial', null, []], 'a number the model could not read is asked for, not filled in');
  orReplies = [reply('sorry'), reply('sorry')];
  assert.deepEqual([(await scan()).status], [502]);
});
