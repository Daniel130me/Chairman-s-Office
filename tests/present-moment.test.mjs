import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {presentMoment,localWhen,PRESENT_MOMENT_RULE} from '../lib/present-moment.mjs';

test('present moment is stated in the world timezone with its region', () => {
  // 07:30 UTC on 29 Dec is 08:30 in Lagos.
  const at = new Date('2026-12-29T07:30:00Z');
  assert.match(presentMoment({timezone: 'Africa/Lagos', region: 'Lagos'}, at), /Tuesday 29 December.*08:30 \(Lagos time\)/);
});

test('a meeting just after midnight is a different day from the evening before', () => {
  assert.match(localWhen('2026-12-29T09:00:00Z', 'Africa/Lagos'), /Tuesday 29 December.*10:00/);
  assert.match(localWhen('2026-12-28T22:30:00Z', 'Africa/Lagos'), /Monday 28 December.*23:30/);
});

test('missing or invalid world timezone still gives a usable moment', () => {
  assert.match(presentMoment(null, new Date('2026-12-29T07:30:00Z')), /29 December.*07:30/);
  assert.match(localWhen('2026-12-29T07:30:00Z', 'Not/AZone'), /^2026-12-29T07:30/);
});

test('every prompt that lets a character write is told the present moment', () => {
  for (const file of ['backend/src/world.mjs', 'lib/missed-call-messages.mjs', 'lib/autonomous-communications.mjs', 'lib/character-agency.mjs', 'lib/report-writing.mjs'])
    assert.match(readFileSync(file, 'utf8'), /presentMoment|worldPresentMoment/, file);
  assert.match(PRESENT_MOMENT_RULE, /tomorrow/);
});
