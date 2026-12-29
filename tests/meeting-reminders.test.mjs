import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {dueMeetingNotice, reminderText, startCallText, REMINDER_LEAD_MINUTES, START_CALL_WINDOW_MINUTES} from '../lib/meeting-reminders.mjs';
import {nextAgendaItem, MEETING_OPEN_GRACE_MS} from '../frontend/src/shell/home-data.js';

const start = Date.parse('2026-12-29T09:00:00Z'); // 10:00 in Lagos
const meeting = extra => ({start_at: new Date(start).toISOString(), status: 'scheduled', reminder_sent_at: null, start_called_at: null, ...extra});
const min = n => n * 60e3;

test('the heads-up goes out within the lead time, once', () => {
  assert.equal(dueMeetingNotice(meeting(), start - min(REMINDER_LEAD_MINUTES + 1)), null);
  assert.equal(dueMeetingNotice(meeting(), start - min(REMINDER_LEAD_MINUTES)), 'reminder');
  assert.equal(dueMeetingNotice(meeting(), start - min(1)), 'reminder');
  assert.equal(dueMeetingNotice(meeting({reminder_sent_at: 'x'}), start - min(5)), null);
});

test('at the start time the board is called in, once, and not hours later', () => {
  assert.equal(dueMeetingNotice(meeting(), start), 'start');
  assert.equal(dueMeetingNotice(meeting({reminder_sent_at: 'x'}), start + min(3)), 'start');
  assert.equal(dueMeetingNotice(meeting({start_called_at: 'x'}), start + min(3)), null);
  assert.equal(dueMeetingNotice(meeting(), start + min(START_CALL_WINDOW_MINUTES + 1)), null);
});

test('a missed heads-up is never sent late: a late tick goes straight to the start call', () => {
  assert.equal(dueMeetingNotice(meeting(), start + min(2)), 'start');
});

test('concluded, cancelled or undated meetings get nothing', () => {
  assert.equal(dueMeetingNotice(meeting({status: 'concluded'}), start), null);
  assert.equal(dueMeetingNotice(meeting({status: 'cancelled'}), start - min(5)), null);
  assert.equal(dueMeetingNotice(meeting({start_at: 'not a date'}), start), null);
  assert.equal(dueMeetingNotice(meeting({status: 'in_progress'}), start), 'start');
});

test('the wording is in-world and in local time', () => {
  const m = {...meeting(), title: 'Progress review', attendee_count: 9};
  const t = reminderText(m, 'Africa/Lagos', start - min(15));
  assert.equal(t.title, 'Board meeting in 15 min');
  assert.match(t.body, /Progress review · Tuesday 29 December.*10:00 · 9 attending/);
  assert.match(startCallText(m), /everyone is in the Boardroom for "Progress review"/);
});

test('reminders run first in every engine tick and notify the Boardroom', () => {
  const engine = readFileSync('lib/world-engine.mjs', 'utf8');
  assert.ok(engine.indexOf("'meeting-reminders'") < engine.indexOf("'real-world-intelligence'"));
  const notes = readFileSync('lib/event-notifications.mjs', 'utf8');
  assert.match(notes, /'meeting-reminder':\{[^}]*target:'board'\}/);
  assert.match(notes, /'meeting-starting':\{[^}]*target:'board'\}/);
});

test('a meeting that has started but not concluded stays on the home screen as happening now', () => {
  const world = {meetings: [{id: 'm', title: 'Progress review', start_at: new Date(start).toISOString(), status: 'in_progress'}]};
  assert.equal(nextAgendaItem(world, start + min(10)).live, true);
  assert.equal(nextAgendaItem(world, start + MEETING_OPEN_GRACE_MS + 1), null);
  assert.equal(nextAgendaItem({meetings: [{...world.meetings[0], status: 'concluded'}]}, start + min(10)), null);
  // Before it starts it is simply next.
  const before = nextAgendaItem(world, start - min(30));
  assert.equal(before.id, 'm');
  assert.equal(before.live, undefined);
});

test('a meeting already under way gets no reminder and no call-in', () => {
  assert.equal(dueMeetingNotice(meeting({has_turns: true}), start - min(5)), null);
  assert.equal(dueMeetingNotice(meeting({has_turns: true}), start + min(2)), null);
});

test('whoever the Chairman calls on speaks first, in the order he names them', async () => {
  const {addressedFirst} = await import('../lib/meeting-session.mjs');
  const people = ['Amara Okafor', 'Daniel Mercer', 'Nadia Mensah', 'Grace Okafor'].map(name => ({name}));
  const order = remark => addressedFirst(people, remark).map(p => p.name.split(' ')[0]);
  assert.deepEqual(order('Daniel, start us off with the numbers.'), ['Daniel', 'Amara', 'Nadia', 'Grace']);
  assert.deepEqual(order('Nadia first, then Daniel.'), ['Nadia', 'Daniel', 'Amara', 'Grace']);
  assert.deepEqual(order('Morning all.'), ['Amara', 'Daniel', 'Nadia', 'Grace']);
  // Whole words only: "Danielle" is not Daniel.
  assert.deepEqual(order('Danielle sends regards.'), ['Amara', 'Daniel', 'Nadia', 'Grace']);
  assert.deepEqual(addressedFirst(people, null), people);
});

test('thanking people is not calling on them', async () => {
  const {addressedFirst} = await import('../lib/meeting-session.mjs');
  const people = ['Amara Okafor', 'Daniel Mercer', 'Nadia Mensah', 'Grace Okafor'].map(name => ({name}));
  const order = remark => addressedFirst(people, remark).map(p => p.name.split(' ')[0]);
  assert.deepEqual(order('Thank you Nadia and Grace. Daniel, where do the numbers stand? Then Amara.'), ['Daniel', 'Amara', 'Nadia', 'Grace']);
  assert.deepEqual(order('Thanks, Nadia.'), ['Amara', 'Daniel', 'Nadia', 'Grace']);
});
