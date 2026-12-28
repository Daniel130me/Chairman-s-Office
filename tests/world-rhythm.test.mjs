import test from 'node:test';
import assert from 'node:assert/strict';
import {isWorldNight, agendaReviewNeeded, AGENDA_MAX_IDLE_HOURS, DEFAULT_NIGHT} from '../lib/world-rhythm.mjs';

// Lagos is UTC+1 all year, so these instants are unambiguous.
const lagos = hhmm => new Date(`2026-12-28T${hhmm}:00+01:00`);

test('the company sleeps through the Chairman’s quiet hours when he uses them', () => {
  const settings = {quiet_enabled: true, quiet_start: '23:00', quiet_end: '06:00'};
  assert.equal(isWorldNight({timezone: 'Africa/Lagos', settings, now: lagos('23:30')}), true);
  assert.equal(isWorldNight({timezone: 'Africa/Lagos', settings, now: lagos('05:59')}), true);
  assert.equal(isWorldNight({timezone: 'Africa/Lagos', settings, now: lagos('06:00')}), false);
  assert.equal(isWorldNight({timezone: 'Africa/Lagos', settings, now: lagos('22:30')}), false, 'his window, not the default');
});

test('without quiet hours the default night is used, in the world’s own time zone', () => {
  const settings = {quiet_enabled: false, quiet_start: '23:00', quiet_end: '06:00'};
  assert.deepEqual(DEFAULT_NIGHT, {start: '22:00', end: '07:00'});
  assert.equal(isWorldNight({timezone: 'Africa/Lagos', settings, now: lagos('22:30')}), true);
  assert.equal(isWorldNight({timezone: 'Africa/Lagos', settings: null, now: lagos('13:00')}), false);
  // 13:00 in Lagos is 23:00 in Sydney (UTC+11 in December).
  assert.equal(isWorldNight({timezone: 'Australia/Sydney', settings: null, now: lagos('13:00')}), true);
});

test('a planning review needs the AI only when something happened, or after a long quiet spell', () => {
  const now = Date.parse('2026-12-28T12:00:00Z');
  const hoursAgo = h => new Date(now - h * 3600e3).toISOString();
  assert.equal(agendaReviewNeeded({newsSinceReview: false, lastReviewedAt: null, now}), true, 'never reviewed');
  assert.equal(agendaReviewNeeded({newsSinceReview: true, lastReviewedAt: hoursAgo(6), now}), true);
  assert.equal(agendaReviewNeeded({newsSinceReview: false, lastReviewedAt: hoursAgo(6), now}), false, 'nothing new: skipped for free');
  assert.equal(agendaReviewNeeded({newsSinceReview: false, lastReviewedAt: hoursAgo(AGENDA_MAX_IDLE_HOURS), now}), true, 'slow-burning goals still move');
});
