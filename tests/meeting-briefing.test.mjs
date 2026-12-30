import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {meetingState, meetingBriefingEntry, MEETING_RECORD_RULE} from '../lib/meeting-briefing.mjs';

const now = Date.parse('2026-12-30T10:00:00Z');
const guests = ['Amara Okafor', 'Daniel Mercer', 'Maya Okoye'];

test('a meeting that ran past its slot says it is still open and who has not spoken', () => {
  const e = meetingBriefingEntry({title: 'Progress review', start_at: '2026-12-29T09:00:00Z', status: 'in_progress',
    guests, spoke: ['Daniel Mercer'], chairman_turns: 2}, 'Africa/Lagos', now);
  assert.equal(e.state, 'started, still open: the Chairman has not concluded it');
  assert.deepEqual(e.spoke, ['Daniel Mercer']);
  assert.deepEqual(e.not_yet_heard, ['Amara Okafor', 'Maya Okoye']);
  assert.equal(e.minutes, undefined);
});

test('booked, unopened and concluded meetings are each described exactly', () => {
  assert.equal(meetingState({start_at: '2026-12-31T09:00:00Z', status: 'scheduled'}, now), 'booked, not started yet');
  assert.equal(meetingState({start_at: '2026-12-29T09:00:00Z', status: 'scheduled', spoke: [], chairman_turns: 0}, now),
    'was due to start but has not been opened');
  const done = meetingBriefingEntry({title: 'Review', start_at: '2026-12-29T09:00:00Z', status: 'concluded', guests,
    spoke: guests, minutes: 'Agreed:\n  freeze hiring.'}, 'Africa/Lagos', now);
  assert.equal(done.state, 'concluded by the Chairman');
  assert.equal(done.minutes, 'Agreed: freeze hiring.');
  assert.deepEqual(done.not_yet_heard, []);
  // A booked meeting does not list speakers.
  assert.equal(meetingBriefingEntry({title: 'Later', start_at: '2026-12-31T09:00:00Z', guests}, 'Africa/Lagos', now).spoke, undefined);
});

test('missing lists are handled, and the rule forbids inventing outcomes', () => {
  const e = meetingBriefingEntry({title: 'X', start_at: '2026-12-29T09:00:00Z', status: 'in_progress', chairman_turns: 1}, 'Africa/Lagos', now);
  assert.deepEqual([e.guests, e.spoke, e.not_yet_heard], [[], [], []]);
  assert.match(MEETING_RECORD_RULE, /Never say a meeting wrapped up/);
});

test('briefings keep a meeting for days after it starts, concluded or not, with who spoke', () => {
  const world = readFileSync('backend/src/world.mjs', 'utf8');
  assert.ok(!world.includes("m.start_at>now()-interval '2 hours'"));
  assert.ok(world.includes('meetingBriefingEntry(m,world.timezone)') && world.includes('MEETING_RECORD_RULE'));
  assert.ok(world.includes('AS spoke') && world.includes('AS chairman_turns'));
});
