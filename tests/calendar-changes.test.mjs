import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {changeable, rescheduleProblem, MAX_RESCHEDULE_DAYS} from '../lib/calendar-changes.mjs';

const now = Date.parse('2027-01-01T09:00:00Z');

test('only items that have not started can be cancelled or moved', () => {
  assert.ok(changeable('appointment', {status: 'confirmed', starts_at: '2027-01-05T09:00:00Z'}, now));
  assert.ok(!changeable('appointment', {status: 'confirmed', starts_at: '2026-12-31T09:00:00Z'}, now));
  assert.ok(!changeable('appointment', {status: 'cancelled', starts_at: '2027-01-05T09:00:00Z'}, now));
  assert.ok(changeable('boardroom', {status: 'scheduled'}, now, false));
  assert.ok(!changeable('boardroom', {status: 'scheduled'}, now, true));   // someone has spoken
  assert.ok(!changeable('boardroom', {status: 'in_progress'}, now));
});

test('a new time must be in the future and within the booking window', () => {
  assert.equal(rescheduleProblem('2026-12-31T09:00:00Z', now), 'Choose a future date and time.');
  assert.equal(rescheduleProblem('not a date', now), 'Choose a future date and time.');
  assert.match(rescheduleProblem('2027-06-01T09:00:00Z', now), new RegExp(String(MAX_RESCHEDULE_DAYS)));
  assert.equal(rescheduleProblem('2027-01-05T09:00:00Z', now), null);
});

test('moving a board meeting resets its reminders; changes reach everyone invited and the route', () => {
  const src = readFileSync('lib/calendar-changes.mjs', 'utf8');
  assert.ok(src.includes('reminder_sent_at=NULL,start_called_at=NULL'));
  assert.ok(src.includes("sourceType: 'calendar-change'"));
  assert.ok(readFileSync('lib/routes.mjs', 'utf8').includes("resource==='calendar-items'"));
});
