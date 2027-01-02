import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {promisesLaterWork, withPromiseCheck, PROMISE_RETRY_NOTE} from '../lib/promise-check.mjs';

test('the real empty promises are caught; plain answers are not', () => {
  for (const promise of [
    "I'll pull the latest market intel and get back to you shortly.",
    "Sure thing—I'll lock it in and send the calendar invite right away.",
    'I will follow up with the auditors tomorrow.',
    "Let me check — I'll let you know.",
    'We will send the summary shortly.']) {
    assert.ok(promisesLaterWork(promise), promise);
  }
  for (const answer of ['Helix worries me most: their 12% price cut takes 3% off our tech sales.', 'Nine people are on payroll.', 'I can’t tell yet; the audit is not filed.', ''])
    assert.ok(!promisesLaterWork(answer), answer);
});

test('a promise of later work is rewritten once; a queued action skips the check', async () => {
  const notes = [];
  const fixed = await withPromiseCheck(async note => { notes.push(note); return note ? 'Helix, because of its price cut.' : "I'll get back to you shortly."; });
  assert.equal(fixed, 'Helix, because of its price cut.');
  assert.equal(notes[1], PROMISE_RETRY_NOTE);
  let asked = 0;
  assert.equal(await withPromiseCheck(async () => { asked++; return "I'll send it over shortly."; }, {enabled: false}), "I'll send it over shortly.");
  assert.equal(asked, 1);
  // A rewrite that still promises is kept: some reply beats none.
  assert.equal(await withPromiseCheck(async () => "I'll follow up."), "I'll follow up.");
});

test('both reply paths check for empty promises, and only when nothing was queued', () => {
  const world = readFileSync('backend/src/world.mjs', 'utf8');
  assert.ok(world.includes('...(queued?[]:[promiseCheck])'));
  assert.ok(world.includes('const queued=Boolean(handoff||groupMeeting||proposed);') && world.includes('replyChecks({world:w,lastOwn,queued,booked:facts.bookedWithChairman})'));
  assert.ok(world.includes('replyChecks({world:w,lastOwn,queued:false,booked:facts.bookedWithChairman})'));
});
