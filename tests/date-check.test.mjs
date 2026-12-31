import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {dateProblem, withDateCheck, PAST_DATE, WRONG_WEEKDAY} from '../lib/date-check.mjs';

const today = new Date('2026-12-31T10:30:00Z');

test('the wrong dates from the real conversation with Amara are caught', () => {
  assert.equal(dateProblem("Sure thing—I'll lock in Thursday 14 Dec, 09:00‑09:30 GMT+1 for the meeting with Ruth.", today), WRONG_WEEKDAY);
  assert.equal(dateProblem('She has Tuesday 12 Dec and Thursday 14 Dec at 09:00 GMT+1.', today), WRONG_WEEKDAY);
  assert.equal(dateProblem('Can we meet on 29 Dec?', today), PAST_DATE);
});

test('correct dates and past events are left alone', () => {
  for (const ok of ['Ruth is free Tuesday 5 January, 10:00.', 'Shall we meet Tuesday 5 Jan 2027?', 'November payroll was paid on 28 Nov.',
    'The review was on Tuesday 29 December.', 'Tuesday 10-10:30 Lagos time works.', 'Meeting on Friday, January 1, 2027?', '']) {
    assert.equal(dateProblem(ok, today), null, ok);
  }
});

test('a wrong date is written again once; still wrong means nothing is sent', async () => {
  const notes = [];
  const fixed = await withDateCheck(async note => { notes.push(note); return note ? 'Tuesday 5 January works.' : 'Thursday 14 Dec works.'; }, {now: 'Thursday 31 December 2026', today});
  assert.equal(fixed, 'Tuesday 5 January works.');
  assert.match(notes[1], /weekday that does not match.*Thursday 31 December 2026/);
  assert.equal(await withDateCheck(async () => 'Thursday 14 Dec works.', {today}), null);
  assert.equal(await withDateCheck(async () => 'Fine.', {today}), 'Fine.');
  assert.equal(await withDateCheck(async () => null, {today}), null);
  // Structured answers: the text to check is picked out.
  assert.deepEqual(await withDateCheck(async () => ({body: 'See you Tuesday 5 January.'}), {today, textOf: d => d.body}), {body: 'See you Tuesday 5 January.'});
});

test('replies, voicemails and stakeholder messages all go through the date check', () => {
  assert.ok(readFileSync('backend/src/world.mjs', 'utf8').includes('withDateCheck('));
  assert.ok(readFileSync('lib/missed-call-messages.mjs', 'utf8').includes('withDateCheck('));
  assert.ok(readFileSync('lib/stakeholder-world.mjs', 'utf8').includes('withDateCheck('));
});
