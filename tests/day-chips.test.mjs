import test from 'node:test';
import assert from 'node:assert/strict';
import {dayChip, withDayChips} from '../frontend/src/api.js';

// The day chips between messages in a chat, as a phone shows them.
const now = new Date(2027, 0, 8, 12, 0); // Fri 8 Jan 2027, local time

test('today and yesterday are named', () => {
  assert.equal(dayChip(new Date(2027, 0, 8, 0, 5), now), 'Today');
  assert.equal(dayChip(new Date(2027, 0, 7, 23, 55), now), 'Yesterday');
});

test('this week shows the weekday, older the date, another year adds the year', () => {
  assert.equal(dayChip(new Date(2027, 0, 5, 9), now), new Date(2027, 0, 5).toLocaleDateString(undefined, {weekday: 'long'}));
  assert.match(dayChip(new Date(2027, 0, 1, 9), now), /1/);
  assert.match(dayChip(new Date(2026, 11, 20, 9), now), /2026/);
});

test('bad or missing dates give no chip', () => {
  assert.equal(dayChip(null, now), '');
  assert.equal(dayChip('not a date', now), '');
});

test('a chip goes before the first message of each day only', () => {
  const messages = [
    {id: 1, at: new Date(2027, 0, 7, 9)},
    {id: 2, at: new Date(2027, 0, 7, 10)},
    {id: 3, at: new Date(2027, 0, 8, 8)}
  ];
  const out = withDayChips(messages, m => m.at, m => 'msg' + m.id, now);
  assert.deepEqual(out.map(e => e.chip || e.node), ['Yesterday', 'msg1', 'msg2', 'Today', 'msg3']);
  assert.equal(new Set(out.filter(e => e.chip).map(e => e.key)).size, 2);
});
