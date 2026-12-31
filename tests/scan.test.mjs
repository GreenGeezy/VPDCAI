// Unit tests for the photo reading contract (convex/lib/scan.ts). Run: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateReading } from '../convex/lib/scan.ts';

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
  assert.deepEqual(r(780, 'F', 60), { status: 'partial', air: null, rh: 60, unit: null });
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
