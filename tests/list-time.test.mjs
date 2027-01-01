import test from 'node:test';
import assert from 'node:assert/strict';
import {listTime, shortTime} from '../frontend/src/api.js';

// Rows in Mail and Messages show a day, not only a time, once a message is older than today.
const now = new Date(2027, 0, 8, 12, 0); // Fri 8 Jan 2027, local time

test('today shows the time', () => {
  const at = new Date(2027, 0, 8, 9, 30);
  assert.equal(listTime(at, now), shortTime(at));
});

test('late last night still reads as yesterday', () => {
  assert.equal(listTime(new Date(2027, 0, 7, 23, 50), now), 'Yesterday');
});

test('within the week shows the weekday, older shows the date', () => {
  assert.equal(listTime(new Date(2027, 0, 4, 10), now), new Date(2027, 0, 4).toLocaleDateString(undefined, {weekday: 'short'}));
  assert.equal(listTime(new Date(2026, 11, 20), now), new Date(2026, 11, 20).toLocaleDateString(undefined, {month: 'short', day: 'numeric', year: 'numeric'}));
  assert.equal(listTime(new Date(2027, 0, 1), now), new Date(2027, 0, 1).toLocaleDateString(undefined, {month: 'short', day: 'numeric'}));
});

test('missing or invalid values show nothing', () => {
  assert.equal(listTime(null, now), '');
  assert.equal(listTime('not a date', now), '');
});

test('calendar days group meetings by the phone\'s own day', async () => {
  const {dayKey} = await import('../frontend/src/apps/calendar/calendar-time.js');
  assert.equal(dayKey(new Date(2027, 0, 6, 23, 59)), '2027-01-06');
  assert.equal(dayKey(new Date(2027, 0, 7, 0, 0)), '2027-01-07');
  assert.equal(dayKey('not a date'), '');
  // Keys sort in date order, which the calendar relies on to list what comes after a day.
  assert.ok(dayKey(new Date(2027, 0, 9)) > dayKey(new Date(2027, 0, 8)));
  assert.ok(dayKey(new Date(2027, 1, 1)) > dayKey(new Date(2027, 0, 31)));
});
