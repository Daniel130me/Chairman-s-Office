import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {impactWords} from '../lib/competitor-briefing.mjs';

test('a move\'s effect is put in words', () => {
  assert.equal(impactWords(-30, 50), 'sales −0.30%, costs +0.50%');
  assert.equal(impactWords(0, 120), 'costs +1.20%');
  assert.equal(impactWords(null, undefined), '');
});

test('every executive\'s briefing carries the competition', () => {
  const world = readFileSync('backend/src/world.mjs', 'utf8');
  assert.ok(world.includes("contact.kind==='internal'?competitorActivity(user.id,world.timezone)"));
  assert.ok(world.includes("competition?'Competitor activity (authoritative"));
  const src = readFileSync('lib/competitor-briefing.mjs', 'utf8');
  assert.ok(src.includes('${CURRENT_PRESSURE_SQL} AS pressure'));   // today's eased pressure, as the Intelligence app shows
});
