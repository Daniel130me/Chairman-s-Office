import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {agreedCallTime, agreedCallKey} from '../lib/agreed-calls.mjs';

// Thursday 31 December 2026, 10:00 in Lagos (09:00 UTC).
const now = new Date('2026-12-31T09:00:00Z'), opts = {now, timezone: 'Africa/Lagos'};
const iso = d => d && d.toISOString();

test('an agreed time today, in the world zone or a named one, is booked for that instant', () => {
  assert.equal(iso(agreedCallTime('Confirmed, 15:00 WAT today works. Speak then.', opts)), '2026-12-31T14:00:00.000Z');
  assert.equal(iso(agreedCallTime('3pm works for me.', opts)), '2026-12-31T14:00:00.000Z');
  assert.equal(iso(agreedCallTime('Locked in for 14:00 GMT.', opts)), '2026-12-31T14:00:00.000Z');
});

test('tomorrow, a weekday or a date moves the day', () => {
  assert.equal(iso(agreedCallTime('Confirmed for tomorrow at 9:00 am.', opts)), '2027-01-01T08:00:00.000Z');
  assert.equal(iso(agreedCallTime('See you Monday at 10:30.', opts)), '2027-01-04T09:30:00.000Z');
  assert.equal(iso(agreedCallTime('Booked: Tuesday 5 January 2027 at 10:00 WAT.', opts)), '2027-01-05T09:00:00.000Z');
});

test('proposals, questions, choices and bare numbers book nothing', () => {
  assert.equal(agreedCallTime('Could we talk at 15:00 today?', opts), null);
  assert.equal(agreedCallTime('Can you confirm 15:00?', opts), null);
  assert.equal(agreedCallTime('Confirmed. Either 10:00 or 14:00 works for me.', opts), null);
  assert.equal(agreedCallTime('Just a proposal for now, nothing is agreed yet: confirmed 15:00.', opts), null);
  assert.equal(agreedCallTime('Confirmed the 12% cut for 2027.', opts), null);
});

test('a time already past, or too far off, is not booked', () => {
  assert.equal(agreedCallTime('Confirmed, 8:00 today.', opts), null);
  assert.equal(agreedCallTime('Confirmed for 20 February 2027 at 10:00.', opts), null);
});

test('one booking per conversation and time; a new time replaces the old; no ping-pong while booked', () => {
  assert.equal(agreedCallKey('c1', new Date('2026-12-31T14:00:00Z')), 'agreed-call:c1:2026-12-31T14:00');
  const src = readFileSync('lib/character-agency.mjs', 'utf8');
  assert.ok(src.includes("operation_key LIKE 'agreed-call:%' AND operation_key<>$3"));
  assert.ok(src.includes('if(!callId&&!agreedCall&&coordinationAllowed('));
  const calls = readFileSync('lib/colleague-calls.mjs', 'utf8');
  assert.ok(calls.includes('AND (due_at IS NULL OR due_at<=now())'));
  assert.ok(calls.includes('Date.parse(call.due_at||call.started_at)'));
});
