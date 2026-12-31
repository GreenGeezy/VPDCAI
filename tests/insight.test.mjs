// Unit tests for the AI insight contract (convex/lib/insight.ts). Run: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  validateRequest, validateOutput, buildBody, parseContent, entitlementActive, readSettings, responseSchema,
  OBSERVATION_TYPES, FOLLOW_UPS, DEFAULT_MODELS, profileFor,
} from '../convex/lib/insight.ts';

export const pairFacts = () => [
  { id: 'F1', metric: 'rh_pct', before: 55, after: 62 },
  { id: 'F2', metric: 'leaf_vpd_kpa', before: 1.31, after: 1.08 },
  { id: 'F3', metric: 'air_temp_c', before: 25, after: 25 },
  { id: 'F4', metric: 'leaf_temp_c', before: null, after: null },
  { id: 'F5', metric: 'days_between', value: 1.2 },
  { id: 'F6', metric: 'target_zone_kpa', min: 0.8, max: 1.2 },
];
export const weekFacts = () => [
  { id: 'W1', metric: 'observations', value: 9 },
  { id: 'W2', metric: 'days_with_readings', value: 5, of: 7 },
  { id: 'W3', metric: 'vpd_kpa_range', min: 0.92, max: 1.44 },
  { id: 'W4', metric: 'gap_day_offsets', value: [-5, -2] },
  { id: 'W5', metric: 'target_zone_kpa', min: 0.8, max: 1.2 },
];
const req = (over = {}) => ({ v: 1, task: 'explain_pair', facts: pairFacts(), appUserId: '$RCAnonymousID:0123456789abcdef', idem: 'abc12345-0001', ...over });

test('accepts the exact payload the app sends', () => {
  const r = validateRequest(req());
  assert.equal(r.ok, true);
  assert.equal(r.facts.length, 6);
  assert.equal(validateRequest(req({ task: 'recap_week', facts: weekFacts() })).ok, true);
});

test('rejects unknown facts, wrong metrics, out-of-range numbers and extra payload', () => {
  assert.equal(validateRequest(req({ facts: [...pairFacts(), { id: 'F9', metric: 'rh_pct', before: 1, after: 2 }] })).ok, false);
  assert.equal(validateRequest(req({ facts: pairFacts().map((f) => (f.id === 'F1' ? { ...f, metric: 'note' } : f)) })).ok, false);
  assert.equal(validateRequest(req({ facts: pairFacts().map((f) => (f.id === 'F1' ? { ...f, after: 140 } : f)) })).ok, false);
  assert.equal(validateRequest(req({ facts: pairFacts().filter((f) => f.id !== 'F2') })).ok, false, 'required fact missing');
  assert.equal(validateRequest(req({ task: 'diagnose' })).ok, false);
  assert.equal(validateRequest(req({ appUserId: 'x' })).ok, false);
  assert.equal(validateRequest(req({ idem: 'no spaces allowed' })).ok, false);
  assert.equal(validateRequest(null).ok, false);
});

test('strips fields the server never needs, such as notes or names', () => {
  const facts = pairFacts().map((f) => (f.id === 'F1' ? { ...f, note: 'my secret tent', room: 'Back room' } : f));
  const r = validateRequest(req({ facts }));
  assert.equal(r.ok, true);
  assert.equal(JSON.stringify(r.facts).includes('secret'), false);
  assert.equal(JSON.stringify(r.facts).includes('Back room'), false);
});

test('the model only ever sees fact IDs, metrics and numbers, never the customer ID', () => {
  const r = validateRequest(req());
  const body = buildBody(r.task, r.facts, profileFor(DEFAULT_MODELS[0]), { maxTokens: 600, maxPriceIn: 1, maxPriceOut: 4 });
  const text = JSON.stringify(body);
  assert.equal(text.includes('RCAnonymousID'), false);
  assert.equal(text.includes('abc12345'), false);
  assert.deepEqual(body.provider.only, ['amazon-bedrock', 'google-vertex']);
  assert.equal(body.provider.zdr, true);
  assert.equal(body.provider.data_collection, 'deny');
  assert.equal(body.provider.require_parameters, true);
  assert.equal(body.response_format.json_schema.strict, true);
  assert.equal('temperature' in body, false, 'Haiku 5.5 rejects temperature');
});

test('response schema only offers supplied IDs and allowed enums', () => {
  const s = responseSchema('recap_week', weekFacts());
  assert.deepEqual(s.properties.factIds.items.enum, ['W1', 'W2', 'W3', 'W4', 'W5']);
  assert.deepEqual(s.properties.observationType.enum, [...OBSERVATION_TYPES.recap_week]);
  assert.deepEqual(s.properties.followUpId.enum, [...FOLLOW_UPS]);
  assert.equal(s.additionalProperties, false);
});

test('output validation drops invented IDs and rejects invented enums', () => {
  const f = pairFacts();
  assert.equal(validateOutput({ factIds: ['F9'], observationType: 'largest_change', followUpId: 'keep_steady', uncertaintyFlag: false }, 'explain_pair', f), null);
  assert.equal(validateOutput({ factIds: ['F1'], observationType: 'root_rot', followUpId: 'keep_steady', uncertaintyFlag: false }, 'explain_pair', f), null);
  assert.equal(validateOutput({ factIds: ['F1'], observationType: 'largest_change', followUpId: 'buy_humidifier', uncertaintyFlag: false }, 'explain_pair', f), null);
  assert.equal(validateOutput({ factIds: ['F1'], observationType: 'largest_change', followUpId: 'keep_steady' }, 'explain_pair', f), null);
  const ok = validateOutput({ factIds: ['F2', 'F9', 'F2', 'F1', 'F3'], observationType: 'largest_change', followUpId: 'add_leaf_temp', uncertaintyFlag: true }, 'explain_pair', f);
  assert.deepEqual(ok.factIds, ['F2', 'F1']);
});

test('zone claims are checked against the numbers', () => {
  const f = pairFacts(); // leaf VPD 1.31 -> 1.08 with zone 0.8 to 1.2: it really moved into the zone
  assert.equal(validateOutput({ factIds: ['F2'], observationType: 'moved_into_zone', followUpId: 'keep_steady', uncertaintyFlag: false }, 'explain_pair', f).observationType, 'moved_into_zone');
  assert.equal(validateOutput({ factIds: ['F2'], observationType: 'moved_out_of_zone', followUpId: 'keep_steady', uncertaintyFlag: false }, 'explain_pair', f).observationType, 'largest_change');
  const steady = validateOutput({ factIds: ['F1'], observationType: 'held_steady', followUpId: 'keep_steady', uncertaintyFlag: false }, 'explain_pair', f);
  assert.equal(steady.observationType, 'largest_change', 'humidity moved 7 points, not steady');
  const w = validateOutput({ factIds: ['W3'], observationType: 'steady_week', followUpId: 'fill_gap', uncertaintyFlag: false }, 'recap_week', weekFacts());
  assert.equal(w.observationType, 'wide_range', '0.52 kPa spread is not steady');
});

test('parses JSON replies, with or without code fences', () => {
  assert.deepEqual(parseContent('```json\n{"a":1}\n```'), { a: 1 });
  assert.deepEqual(parseContent('{"a":1}'), { a: 1 });
  assert.equal(parseContent('not json'), null);
  assert.equal(parseContent(undefined), null);
});

test('entitlement check honors expiry and grace periods', () => {
  const now = Date.parse('2026-12-17T12:00:00Z');
  const sub = (e) => ({ subscriber: { entitlements: { vpd_pro: e } } });
  assert.equal(entitlementActive(sub({ expires_date: '2026-12-20T00:00:00Z' }), 'vpd_pro', now), true);
  assert.equal(entitlementActive(sub({ expires_date: '2026-12-01T00:00:00Z' }), 'vpd_pro', now), false);
  assert.equal(entitlementActive(sub({ expires_date: '2026-12-01T00:00:00Z', grace_period_expires_date: '2026-12-18T00:00:00Z' }), 'vpd_pro', now), true);
  assert.equal(entitlementActive(sub({ expires_date: null }), 'vpd_pro', now), true);
  assert.equal(entitlementActive({ subscriber: { entitlements: {} } }, 'vpd_pro', now), false);
  assert.equal(entitlementActive(null, 'vpd_pro', now), false);
});

test('settings default to safe values and the kill switch is off unless enabled', () => {
  const d = readSettings({});
  assert.equal(d.enabled, false);
  assert.equal(d.weeklyLimit, 8);
  assert.equal(d.monthlyCapUsd, 3.5);
  assert.deepEqual(d.alertsUsd, [2, 3]);
  assert.deepEqual(d.models.map((m) => m.id), ['anthropic/claude-haiku-5.5', 'openai/gpt-6-luna']);
  assert.deepEqual(d.scan.models.map((m) => m.id), ['openai/gpt-6.1-terra', 'anthropic/claude-haiku-5.5']);
  assert.ok(d.scan.models.every((m) => m.only?.length), 'photo models only run where prompts are never kept');
  assert.deepEqual(readSettings({ OPENROUTER_MODELS: 'a/b', OPENROUTER_SCAN_MODELS: 'e/f' }).scan.models.map((m) => m.id), ['e/f']);
  const c = readSettings({ AI_ENABLED: 'true', OPENROUTER_MODELS: 'a/b, c/d', AI_WEEKLY_LIMIT: '3' });
  assert.equal(c.enabled, true);
  assert.deepEqual(c.models.map((m) => m.id), ['a/b', 'c/d']);
  assert.equal(c.weeklyLimit, 3);
});

test('worst-case reserve covers the price ceiling for every attempt', () => {
  const s = readSettings({});
  const worst = (1500 * s.limits.maxPriceIn + s.limits.maxTokens * s.limits.maxPriceOut) / 1e6;
  assert.ok(s.reservePerCallUsd >= worst, `${s.reservePerCallUsd} >= ${worst}`);
});
