import test from 'node:test';
import assert from 'node:assert/strict';
import {claimsBooking, withBookingCheck, BOOKING_RETRY_NOTE} from '../lib/booking-check.mjs';

test('spots a reply that treats a call with the Chairman as booked', () => {
  // Both seen live from Dr. Kovács, with nothing on the calendar.
  assert.equal(claimsBooking('Our call is set for Tuesday 5 January at 10 am CET, which is also 10 am your local time in Lagos.'), true);
  assert.equal(claimsBooking('Let’s stick to the agenda we’ve set for the 5 January alignment call.'), true);
  assert.equal(claimsBooking("I've booked our call for Thursday."), true);
  assert.equal(claimsBooking('The meeting has been confirmed.'), true);
  assert.equal(claimsBooking('See you at our Tuesday meeting.'), true);
});

test('leaves offers and questions about a time alone', () => {
  assert.equal(claimsBooking('I’m available for a brief call on Tuesday or Thursday morning next week.'), false);
  assert.equal(claimsBooking('Could we set a brief call early next week?'), false);
  assert.equal(claimsBooking('No time was ever fixed for a call. Would Tuesday at 10 suit you?'), false);
  assert.equal(claimsBooking(''), false);
});

test('writes the reply once more when it claims a booking, and only when the check is on', async () => {
  const notes = [];
  const generate = async note => { notes.push(note); return note ? 'No time was ever fixed. Does Tuesday at 10 suit you?' : 'Our call is set for Tuesday.'; };
  assert.equal(await withBookingCheck(generate), 'No time was ever fixed. Does Tuesday at 10 suit you?');
  assert.deepEqual(notes, ['', BOOKING_RETRY_NOTE]);
  notes.length = 0;
  assert.equal(await withBookingCheck(generate, {enabled: false}), 'Our call is set for Tuesday.');
  assert.deepEqual(notes, ['']);
});

test('both text reply paths run the booking check with what characterPrompt found', async () => {
  const {readFileSync} = await import('node:fs');
  const world = readFileSync(new URL('../backend/src/world.mjs', import.meta.url), 'utf8');
  assert.equal((world.match(/withBookingCheck\(bookingNote=>ask\(system\+note\+repeatNote\+promiseNote\+bookingNote,/g) || []).length, 2);
  assert.equal((world.match(/\{enabled:!facts\.bookedWithChairman\}/g) || []).length, 2);
  assert.match(world, /if\(facts\)facts\.bookedWithChairman=bookedWithChairman\.length>0\|\|upcomingMeetings\.length>0;/);
});
