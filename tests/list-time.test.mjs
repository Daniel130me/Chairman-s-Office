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
