// Score OpenRouter models on reading thermometer photos before changing OPENROUTER_MODELS in Convex.
//   OPENROUTER_API_KEY=... node tools/scan-eval.mjs <folder with labels.json> [--models a/b,c/d] [--max-usd 0.05]
// labels.json: [{ file, t, u: "F"|"C", h, hard?, kind? }], with t and h null when the photo shows no display.
// Uses the same prompt, limits and checks as the server. The key is read from the environment and never printed.
import fs from 'node:fs';
import path from 'node:path';
import { buildScanBody, mergeReadings, validateReading } from '../convex/lib/scan.ts';
import { parseContent, profileFor, readSettings, DEFAULT_MODELS } from '../convex/lib/insight.ts';

const key = process.env.OPENROUTER_API_KEY;
const dir = process.argv[2];
if (!key || !dir) {
  console.error('Set OPENROUTER_API_KEY and pass a folder with labels.json.');
  process.exit(1);
}
const arg = (name, dflt) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : dflt;
};
const maxUsd = Number(arg('max-usd', 0.05));
const labels = JSON.parse(fs.readFileSync(path.join(dir, 'labels.json'), 'utf8'));
const limits = readSettings({}).limits;
let spent = 0;
const byModel = [];

const near = (a, b, d) => a !== null && b !== null && Math.abs(a - b) <= d;

async function readOne(l, m) {
  if (spent >= maxUsd) return { ...l, verdict: 'skipped' };
  const t0 = Date.now();
  try {
    const image = fs.readFileSync(path.join(dir, l.file)).toString('base64');
    const r = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(20000),
      body: JSON.stringify(buildScanBody(image, m, limits)),
    });
    if (!r.ok) return { ...l, verdict: 'error', got: `${r.status} ${(await r.text()).slice(0, 160)}` };
    const j = await r.json();
    const cost = j.usage?.cost ?? 0;
    spent += cost;
    const g = validateReading(parseContent(j.choices?.[0]?.message?.content), 'F');
    const want = l.t === null ? null : l.u === 'F' ? ((l.t - 32) * 5) / 9 : l.t;
    const [tAir, tRh] = l.kind === 'dial' ? [1.2, 3] : [0.06, 0.5]; // a needle can only be read to the nearest mark
    const wrong = g && ((g.air !== null && !near(g.air, want, tAir)) || (g.rh !== null && !near(g.rh, l.h, tRh)));
    const verdict = !g ? 'bad reply' : wrong ? 'WRONG NUMBER' : l.t === null || g.status === 'ok' ? 'correct' : 'asked again';
    const got = g && `${g.status} ${g.air === null ? '-' : g.air.toFixed(1) + 'C'} ${g.rh ?? '-'}% ${g.unit ?? ''}`;
    return { ...l, verdict, cost, ms: Date.now() - t0, got, read: g };
  } catch (e) {
    return { ...l, verdict: 'error', got: String(e).slice(0, 80) };
  }
}

for (const id of arg('models', DEFAULT_MODELS.join(',')).split(',')) {
  const m = profileFor(id);
  const rows = [];
  const queue = [...labels];
  const worker = async () => { while (queue.length) rows.push(await readOne(queue.shift(), m)); };
  await Promise.all([worker(), worker(), worker(), worker(), worker()]);
  byModel.push(rows);
  const n = (v) => rows.filter((r) => r.verdict === v).length;
  const ms = rows.map((r) => r.ms).filter(Boolean).sort((a, b) => a - b);
  const paid = rows.filter((r) => r.cost);
  console.log(`\n${id}: ${n('correct')} correct, ${n('asked again')} asked for another photo, ${n('WRONG NUMBER')} wrong, of ${rows.length}`);
  if (paid.length) console.log(`  median ${ms[ms.length >> 1]} ms, slowest ${ms.at(-1)} ms, $${(paid.reduce((a, r) => a + r.cost, 0) / paid.length).toFixed(6)} a photo`);
  for (const r of rows.filter((x) => x.verdict !== 'correct').sort((a, b) => a.file.localeCompare(b.file))) {
    console.log(`  ${r.file} ${r.kind ?? ''}${r.hard ? ' (hard)' : ''}: ${r.verdict}, shown ${r.t}${r.u} ${r.h}%, got ${r.got ?? ''}`);
  }
}
// What the app does: both models read the photo, and any number they don't agree on gets a "check this" mark.
if (byModel.length > 1) {
  const t = { sure: 0, marked: 0, again: 0, bad: 0 };
  const notes = [];
  for (const l of labels) {
    const [a, b] = byModel.map((rows) => rows.find((r) => r.file === l.file)?.read ?? null);
    const g = mergeReadings(a, b);
    const want = l.t === null ? null : l.u === 'F' ? ((l.t - 32) * 5) / 9 : l.t;
    const [tAir, tRh] = l.kind === 'dial' ? [1.2, 3] : [0.06, 0.5];
    if (!g || (g.status !== 'ok' && l.t !== null)) { t.again++; notes.push(`${l.file} ${l.kind}: asks for another photo`); continue; }
    if (l.t === null) { if (g.air === null && g.rh === null) t.sure++; else { t.bad++; notes.push(`${l.file}: numbers from a photo with no display`); } continue; }
    const wrong = [near(g.air, want, tAir) ? '' : 'air', near(g.rh, l.h, tRh) ? '' : 'rh'].filter(Boolean);
    if (wrong.some((k) => !g.check.includes(k))) { t.bad++; notes.push(`${l.file} ${l.kind}: WRONG WITHOUT A MARK (${wrong})`); } else if (g.check.length) { t.marked++; notes.push(`${l.file} ${l.kind}: marked ${g.check}${wrong.length ? ', and it was wrong' : ', but it was right'}`); } else t.sure++;
  }
  console.log(`\nTogether: ${t.sure} right with no mark, ${t.marked} marked to check, ${t.again} ask for another photo, ${t.bad} wrong without a mark, of ${labels.length}`);
  for (const x of notes) console.log('  ' + x);
}
console.log(`\nspent $${spent.toFixed(4)}`);
