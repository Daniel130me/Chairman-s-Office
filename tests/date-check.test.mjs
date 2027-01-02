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

test('"schedule another time with her" is an instruction Amara acts on, live or late', async () => {
  const {asksToSchedule} = await import('../lib/calendar-actions.mjs');
  for (const yes of ['Schedule another time with her', 'Please reschedule', 'Book a call with Ruth', 'Find a slot with Daniel', 'Arrange a meeting with Omar'])
    assert.ok(asksToSchedule(yes), yes);
  for (const no of ['How did the review go?', 'Thanks Amara', 'What time is it in Berlin?', 'Find out what time the shipment arrives']) assert.ok(!asksToSchedule(no), no);
  const world = readFileSync('backend/src/world.mjs', 'utf8');
  assert.equal((world.match(/handleChiefOfStaffCalendarRequest\(\{user,world:w,contact/g) || []).length, 2);
  assert.equal((world.match(/withDateCheck\(note=>withRepeatCheck\(repeatNote=>withPromiseCheck\(promiseNote=>withBookingCheck\(bookingNote=>ask\(system\+note\+repeatNote\+promiseNote\+bookingNote/g) || []).length, 2);
});

test('"with her" means the one pending person the conversation was just about', async () => {
  const {proposalInConversation} = await import('../lib/calendar-actions.mjs');
  const pending = [{id: 1, contact_name: 'Ruth Mensah'}, {id: 2, contact_name: 'Aisha Rahman'}, {id: 3, contact_name: 'Elena Moretti'}];
  const history = [{body: 'Earlier chat about Aisha'}, {body: 'x'}, {body: 'y'}, {body: 'Just spoke to Ruth, she is free Tuesday.'}, {body: 'Schedule another time with her'}];
  assert.equal(proposalInConversation(pending, history).id, 1);
  assert.equal(proposalInConversation(pending, [{body: 'Ruth and Aisha both wrote.'}]), null);   // two named: ask
  assert.equal(proposalInConversation(pending, [{body: 'Thanks'}]), null);                       // none named: ask
  assert.equal(proposalInConversation(pending, []), null);
});

test('every present-moment line carries the coming days with their weekdays', async () => {
  const {presentMoment} = await import('../lib/present-moment.mjs');
  const {calendarAhead} = await import('../lib/date-check.mjs');
  const line = presentMoment({timezone: 'Africa/Lagos', region: 'Lagos'}, new Date('2026-12-31T10:30:00Z'));
  assert.match(line, /^Thursday 31 December.*\(Lagos time\)\. Coming days: Thu 31 Dec 2026 \(New Year's Eve; financial year end\), Fri 1 Jan 2027/);
  assert.match(line, /Tue 5 Jan 2027, Wed 6 Jan 2027, Thu 7 Jan 2027/);
  assert.equal(calendarAhead(new Date('2026-12-31T23:30:00Z'), 'Africa/Lagos', 1), 'Fri 1 Jan 2027');   // local day, not UTC
  assert.match(presentMoment(null, new Date('2026-12-31T10:30:00Z')), /Coming days: Thu 31 Dec 2026/);
});

test('a year-less date is judged as its nearest occurrence, and weekday words must be whole', () => {
  assert.equal(dateProblem('Wednesday 7 Jan works for the call.', today), WRONG_WEEKDAY);   // 7 Jan 2027 is a Thursday
  assert.equal(dateProblem('Thursday 7 Jan works for the call.', today), null);
  assert.equal(dateProblem('I am satisfied 5 Jan works for the call.', today), null);        // "satisfied" is not Saturday
  assert.equal(dateProblem('Monthly 5 Jan review slot.', today), null);
});

test('a weekday slip with one clear fix is corrected in place instead of rewritten', async () => {
  const {fixWeekdays} = await import('../lib/date-check.mjs');
  const now = new Date('2026-12-31T11:40:00Z');
  assert.equal(fixWeekdays('Tuesday 2 Jan 2027 at 10:00 works for the call.', now), 'Tuesday 5 Jan 2027 at 10:00 works for the call.');
  assert.equal(fixWeekdays('Wednesday 7 Jan works, or Tuesday 5 Jan.', now), 'Wednesday 6 Jan works, or Tuesday 5 Jan.');
  assert.equal(fixWeekdays('Thursday 14 Dec works for the call.', now), null);   // the only fit is in the past
  let asked = 0;
  const reply = await withDateCheck(async () => { asked++; return 'Tuesday 2 Jan 2027 at 10:00 works for the call.'; }, {today: now});
  assert.equal(reply, 'Tuesday 5 Jan 2027 at 10:00 works for the call.');
  assert.equal(asked, 1);   // corrected, not asked again
  const decision = await withDateCheck(async () => ({body: 'Can we meet Tuesday 2 Jan?'}), {today: now, textOf: d => d.body, withText: (d, t) => ({...d, body: t})});
  assert.deepEqual(decision, {body: 'Can we meet Tuesday 5 Jan?'});
});
