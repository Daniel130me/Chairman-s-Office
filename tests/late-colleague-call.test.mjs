import test from 'node:test';
import assert from 'node:assert/strict';

// A booked call that runs late opens as a late call, not with yesterday's "tomorrow".
const {callTiming, LATE_CALL_MINUTES, LATE_CALL_RULE, AI_SILENT_PATIENCE_HOURS, CAPACITY_PATIENCE_HOURS} =
  await import('../lib/colleague-calls.mjs');

const due = '2027-01-01T08:30:00.000Z';
const written = '2026-12-31T22:58:08.190Z';

test('a call with no agreed time is never late', () => {
  assert.equal(callTiming({due_at: null, started_at: written}, Date.parse(due)), null);
  assert.equal(callTiming({}, Date.now()), null);
  assert.equal(callTiming({due_at: 'not a date'}, Date.now()), null);
});

test('a call just past its time is on time', () => {
  assert.equal(callTiming({due_at: due}, Date.parse(due) + (LATE_CALL_MINUTES - 1) * 60_000), null);
});

test('a late call says how late, when it was agreed and when its reason was written', () => {
  const timing = callTiming({due_at: due, started_at: written}, Date.parse(due) + 4 * 3600_000 + 30_000);
  assert.deepEqual(timing, {agreedFor: due, minutesLate: 240, reasonWrittenAt: written});
  assert.equal(callTiming({due_at: due}, Date.parse(due) + 3600_000).reasonWrittenAt, null);
});

test('the late-call rule stays in-world and the silent-AI wait matches other background work', () => {
  assert.doesNotMatch(LATE_CALL_RULE, /\b(simulat|fiction|AI)\w*/i);
  assert.equal(AI_SILENT_PATIENCE_HOURS, CAPACITY_PATIENCE_HOURS);
});
