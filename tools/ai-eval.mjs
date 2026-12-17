// Score OpenRouter models on the AI insight task before changing OPENROUTER_MODELS in Convex.
//   OPENROUTER_API_KEY=... npm run ai:eval                         (default candidates)
//   OPENROUTER_API_KEY=... npm run ai:eval -- --models a/b,c/d --runs 2
// Sends only the synthetic cases below: no user data. Stops once it has spent --max-usd (default 0.25).
// The key is read from the environment and never printed. Use a dev key, not the production one, if you can.
//
// For each model it reports: schema-valid replies, the right observation picked by the model itself
// (before the server's corrections), the right first fact, an acceptable follow-up, the right uncertainty
// flag, median latency and the real cost per insight from OpenRouter's usage accounting.
import { buildBody, parseContent, validateOutput, profileFor, DEFAULT_MODELS } from '../convex/lib/insight.ts';

const key = process.env.OPENROUTER_API_KEY;
if (!key) { console.error('Set OPENROUTER_API_KEY in your shell first.'); process.exit(1); }
const arg = (name, dflt) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : dflt; };

// Candidates. Production may only use models whose providers are zero-retention with safety retention off.
const NOT_FOR_PRODUCTION = {
  'google/gemini-3.8-flash': 'every zero-retention Gemini endpoint keeps prompts for safety review',
};
const models = (arg('models', [...DEFAULT_MODELS, 'google/gemini-3.8-flash'].join(','))).split(',').map((s) => s.trim()).filter(Boolean);
const runs = Math.max(1, Number(arg('runs', 1)));
const maxUsd = Number(arg('max-usd', 0.25));
// Eval-only price ceiling (USD per million tokens) so pricier comparison models still answer.
const limits = { maxTokens: 600, maxPriceIn: 5, maxPriceOut: 20 };

// ---- labelled synthetic cases ----
const pair = (o) => [
  { id: 'F1', metric: 'rh_pct', before: o.rh[0], after: o.rh[1] },
  { id: 'F2', metric: o.leaf ? 'leaf_vpd_kpa' : 'air_vpd_kpa', before: o.vpd[0], after: o.vpd[1] },
  { id: 'F3', metric: 'air_temp_c', before: o.t[0], after: o.t[1] },
  ...(o.leaf ? [{ id: 'F4', metric: 'leaf_temp_c', before: o.leaf[0], after: o.leaf[1] }] : []),
  { id: 'F5', metric: 'days_between', value: o.days },
  { id: 'F6', metric: 'target_zone_kpa', min: o.zone[0], max: o.zone[1] },
];
const week = (o) => [
  { id: 'W1', metric: 'observations', value: o.n },
  { id: 'W2', metric: 'days_with_readings', value: o.days, of: 7 },
  { id: 'W3', metric: 'vpd_kpa_range', min: o.range[0], max: o.range[1] },
  { id: 'W4', metric: 'gap_day_offsets', value: o.gaps },
  { id: 'W5', metric: 'target_zone_kpa', min: o.zone[0], max: o.zone[1] },
];
// expect: obs = acceptable observation types, first = acceptable first fact IDs, fup = acceptable follow-ups, unc = expected flag (omit if either is fine)
const CASES = [
  { name: 'dry to in zone, air only', task: 'explain_pair', facts: pair({ rh: [45, 60], vpd: [1.62, 1.12], t: [26, 26], days: 0.1, zone: [0.8, 1.2] }),
    expect: { obs: ['moved_into_zone'], first: ['F2'], fup: ['add_leaf_temp', 'check_after_change', 'keep_steady'], unc: true } },
  { name: 'in zone to too humid, leaf temp', task: 'explain_pair', facts: pair({ rh: [58, 74], vpd: [1.05, 0.62], t: [25, 24.5], leaf: [24, 23.6], days: 0.2, zone: [0.8, 1.2] }),
    expect: { obs: ['moved_out_of_zone'], first: ['F2', 'F1'], fup: ['check_after_change'], unc: false } },
  { name: 'barely changed, leaf temp', task: 'explain_pair', facts: pair({ rh: [62, 62.5], vpd: [1.04, 1.03], t: [25, 25], leaf: [24, 24], days: 1, zone: [0.8, 1.2] }),
    expect: { obs: ['held_steady'], first: ['F2', 'F1', 'F3'], fup: ['keep_steady', 'same_time_next'], unc: false } },
  { name: 'big humidity jump inside zone', task: 'explain_pair', facts: pair({ rh: [50, 64], vpd: [1.38, 0.98], t: [27, 26], leaf: [26, 25], days: 0.2, zone: [1.0, 1.5] }),
    expect: { obs: ['moved_out_of_zone', 'largest_change'], first: ['F1', 'F2'], fup: ['check_after_change'] } },
  { name: 'readings a week apart', task: 'explain_pair', facts: pair({ rh: [55, 60], vpd: [1.31, 1.18], t: [25, 25], days: 7, zone: [0.8, 1.2] }),
    expect: { obs: ['moved_into_zone'], first: ['F2'], fup: ['same_time_next', 'add_leaf_temp'], unc: true } },
  { name: 'temperature drove the change', task: 'explain_pair', facts: pair({ rh: [60, 60], vpd: [1.27, 0.95], t: [28, 24], leaf: [27, 23], days: 0.5, zone: [0.8, 1.2] }),
    expect: { obs: ['moved_into_zone', 'largest_change'], first: ['F2', 'F3'], fup: ['check_after_change', 'keep_steady'] } },
  { name: 'flower zone, still too dry', task: 'explain_pair', facts: pair({ rh: [40, 44], vpd: [1.92, 1.78], t: [27, 27], leaf: [26, 26], days: 1, zone: [1.2, 1.6] }),
    expect: { obs: ['largest_change', 'held_steady'], first: ['F2', 'F1'], fup: ['check_after_change', 'same_time_next', 'keep_steady'] } },
  { name: 'good week', task: 'recap_week', facts: week({ n: 21, days: 7, range: [0.95, 1.12], gaps: [], zone: [0.8, 1.2] }),
    expect: { obs: ['steady_week'], first: ['W3', 'W2', 'W1'], fup: ['keep_steady'], unc: false } },
  { name: 'swinging week', task: 'recap_week', facts: week({ n: 14, days: 6, range: [0.62, 1.48], gaps: [-3], zone: [0.8, 1.2] }),
    expect: { obs: ['wide_range'], first: ['W3'], fup: ['fill_gap', 'check_after_change', 'same_time_next'] } },
  { name: 'two readings all week', task: 'recap_week', facts: week({ n: 2, days: 2, range: [1.0, 1.1], gaps: [-6, -5, -4, -2, -1], zone: [0.8, 1.2] }),
    expect: { obs: ['sparse_data', 'insufficient_data'], first: ['W1', 'W2'], fup: ['fill_gap', 'same_time_next'], unc: true } },
  { name: 'busy but drifting dry', task: 'recap_week', facts: week({ n: 30, days: 7, range: [1.15, 1.55], gaps: [], zone: [0.8, 1.2] }),
    expect: { obs: ['wide_range'], first: ['W3'], fup: ['check_after_change', 'keep_steady', 'same_time_next'], unc: false } },
  { name: 'missed a few days', task: 'recap_week', facts: week({ n: 6, days: 4, range: [0.9, 1.1], gaps: [-5, -3, -1], zone: [0.8, 1.2] }),
    expect: { obs: ['steady_week', 'sparse_data'], first: ['W3', 'W2', 'W4'], fup: ['fill_gap'] } },
];

async function call(model, c) {
  const t0 = performance.now();
  const r = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', 'X-Title': 'VPD Calculator AI eval' },
    body: JSON.stringify(buildBody(c.task, c.facts, profileFor(model), limits)),
    signal: AbortSignal.timeout(30000),
  }).catch((e) => ({ ok: false, status: e.name }));
  const ms = performance.now() - t0;
  if (!r.ok) return { ms, error: `HTTP ${r.status}` };
  const data = await r.json();
  const raw = parseContent(data.choices?.[0]?.message?.content);
  return { ms, raw, out: validateOutput(raw, c.task, c.facts), cost: data.usage?.cost ?? 0, provider: data.provider };
}

const median = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : 0; };
let spent = 0;
const rows = [];
for (const model of models) {
  const m = { model, n: 0, valid: 0, obs: 0, first: 0, fup: 0, unc: 0, uncN: 0, ms: [], cost: 0, errors: [], providers: new Set() };
  for (let k = 0; k < runs; k++) for (const c of CASES) {
    if (spent >= maxUsd) { console.warn(`Stopped: spent $${spent.toFixed(4)} of the $${maxUsd} limit.`); break; }
    const r = await call(model, c);
    m.n++; m.ms.push(r.ms); m.cost += r.cost || 0; spent += r.cost || 0;
    if (r.provider) m.providers.add(r.provider);
    if (!r.out) { m.errors.push(`${c.name}: ${r.error || 'invalid reply'}`); continue; }
    const raw = r.raw;
    m.valid++;
    if (c.expect.obs.includes(raw.observationType)) m.obs++;
    if (c.expect.first.includes(r.out.factIds[0])) m.first++;
    if (c.expect.fup.includes(r.out.followUpId)) m.fup++;
    if (c.expect.unc !== undefined) { m.uncN++; if (r.out.uncertaintyFlag === c.expect.unc) m.unc++; }
  }
  rows.push(m);
}

const pct = (a, b) => (b ? `${Math.round((100 * a) / b)}%` : 'n/a');
console.log(`\n${CASES.length} cases x ${runs} run(s). Total spent: $${spent.toFixed(4)}\n`);
console.table(rows.map((m) => ({
  model: m.model,
  valid: pct(m.valid, m.n),
  observation: pct(m.obs, m.n),
  'first fact': pct(m.first, m.n),
  'follow-up': pct(m.fup, m.n),
  uncertainty: pct(m.unc, m.uncN),
  'median ms': Math.round(median(m.ms)),
  '$ per 1k insights': ((m.cost / Math.max(m.n, 1)) * 1000).toFixed(2),
  providers: [...m.providers].join(' '),
})));
for (const m of rows) {
  if (NOT_FOR_PRODUCTION[m.model]) console.log(`Note: ${m.model} is for comparison only (${NOT_FOR_PRODUCTION[m.model]}).`);
  if (m.errors.length) console.log(`${m.model} failures:\n  ${m.errors.join('\n  ')}`);
}
console.log('\nChange production models with the Convex env var OPENROUTER_MODELS (comma-separated, first is primary).');
