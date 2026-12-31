// Unit tests for the photo reading contract (convex/lib/scan.ts). Run: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkedReading, validateReading } from '../convex/lib/scan.ts';

const r = (temperature, temperatureUnit, humidity, status = 'ok', fallback = 'F') => validateReading({ status, temperature, temperatureUnit, humidity }, fallback);

test('Fahrenheit and Celsius displays both come back in Celsius', () => {
  assert.ok(Math.abs(r(77, 'F', 55).air - 25) < 1e-9);
  assert.equal(r(24.6, 'C', 55).air, 24.6);
});
test('a display without a unit is read by size, then by the phone setting', () => {
  assert.equal(r(78, 'unknown', 60, 'ok', 'C').unit, 'F');
  assert.equal(r(24.5, 'unknown', 60, 'ok', 'F').unit, 'C');
  assert.equal(r(45, 'unknown', 60, 'ok', 'F').unit, 'F');
});
test('impossible numbers are dropped, not shown', () => {
  assert.deepEqual(r(780, 'F', 60), { status: 'partial', air: null, rh: 60, unit: null, span: null });
  assert.equal(r(78, 'F', 0).status, 'partial');
  assert.equal(r(78, 'F', 140).rh, null);
  assert.equal(r(null, 'unknown', null, 'ok').status, 'unreadable');
  assert.equal(r(null, 'unknown', null, 'no_display').status, 'no_display');
});
test('a status that contradicts the numbers is corrected', () => {
  assert.equal(r(78, 'F', 60, 'unreadable').status, 'ok');
  assert.equal(r(78, 'F', null, 'ok').status, 'partial');
});
test('anything that is not a checked reply is refused', () => {
  for (const x of [null, 'ok', {}, { status: 'great' }]) assert.equal(validateReading(x, 'F'), null);
  assert.equal(r('78', 'F', '60').status, 'unreadable');
});
const d = (x, fallback = 'F') => validateReading({ status: 'ok', temperature: 72, temperatureUnit: 'F', humidity: 65, temperatureLow: null, temperatureHigh: null, humidityLow: null, humidityHigh: null, ...x }, fallback);
test('the lows and highs a display remembers come back in Celsius', () => {
  const s = d({ temperatureLow: 63, temperatureHigh: 75, humidityLow: 58, humidityHigh: 70 }).span;
  assert.ok(Math.abs(s.airLo - 17.22) < 0.01 && Math.abs(s.airHi - 23.89) < 0.01);
  assert.deepEqual([s.rhLo, s.rhHi], [58, 70]);
  assert.equal(d({}).span, null, 'a display without them gives none');
  assert.deepEqual(d({ humidityHigh: 70 }).span, { airLo: null, airHi: null, rhLo: null, rhHi: 70 });
});
test('a low or high that contradicts the reading is left out, and the reading stays', () => {
  const g = d({ temperatureLow: 78, temperatureHigh: 80, humidityLow: 58, humidityHigh: 70 });
  assert.deepEqual([g.status, g.span.airLo, g.span.airHi, g.span.rhHi], ['ok', null, null, 70]);
  assert.equal(d({ humidityLow: 58, humidityHigh: 60 }).span, null);
  assert.equal(d({ humidityHigh: 170 }).span, null);
  assert.equal(d({ temperature: null, temperatureLow: 60, temperatureHigh: 70 }).span, null, 'no span without a current reading to check it against');
});
test('the backup reader\'s numbers are all marked, and its lows and highs are left out', () => {
  const g = d({ humidityHigh: 70 });
  assert.deepEqual([checkedReading(g, false).check, checkedReading(g, false).span.rhHi], [[], 70]);
  assert.deepEqual([checkedReading(g, true).check, checkedReading(g, true).span], [['air', 'rh'], null]);
  assert.deepEqual(checkedReading(d({ temperature: null }), true).check, ['rh']);
});
