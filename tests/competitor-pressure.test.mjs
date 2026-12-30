import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {currentPressure, QUIET_PRESSURE, EASE_PER_WEEK} from '../lib/competitor-pressure.mjs';

const now = Date.parse('2026-12-30T12:00:00Z');
const weeksAgo = w => new Date(now - w * 7 * 86400000 - 1000).toISOString();

test('pressure eases for each quiet week and stops at the quiet level', () => {
  assert.equal(currentPressure({competitive_pressure: 82, last_move_at: weeksAgo(0)}, now), 82);
  assert.equal(currentPressure({competitive_pressure: 82, last_move_at: weeksAgo(2)}, now), 82 - 2 * EASE_PER_WEEK);
  assert.equal(currentPressure({competitive_pressure: 82, last_move_at: weeksAgo(52)}, now), QUIET_PRESSURE);
});

test('a competitor that never moved, or started below the quiet level, keeps its figure', () => {
  assert.equal(currentPressure({competitive_pressure: 25, last_move_at: null}, now), 25);
  assert.equal(currentPressure({competitive_pressure: 20, last_move_at: weeksAgo(10)}, now), 20);
  assert.equal(currentPressure({}, now), 0);
});

test('every reader and the next move use the eased figure; the screen shows the latest move', () => {
  const engine = readFileSync('lib/market-engine.mjs', 'utf8');
  assert.equal((engine.match(/\$\{CURRENT_PRESSURE_SQL\}/g) || []).length, 3);
  assert.ok(engine.includes('AS latest_move'));
  assert.ok(readFileSync('frontend/src/apps/intelligence/Intelligence.jsx', 'utf8').includes('Latest move:'));
});
