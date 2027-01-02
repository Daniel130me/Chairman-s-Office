import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {mayBeGroupMeeting, parseGroupMeeting, meetingStart, resolveAttendees, MAX_MEETING_ATTENDEES} from '../lib/group-meetings.mjs';

const staff = [
  {id: 'a', name: 'Amara Okafor', title: 'Chief of Staff', company_name: 'Node 71 Technology'},
  {id: 'd', name: 'Daniel Mercer', title: 'Group CFO', company_name: 'Node 71 Technology'},
  {id: 'n', name: 'Nadia Mensah', title: 'Chief Operating Officer', company_name: 'Node 71 Finance'}
];

test('only group meeting requests reach the parser', () => {
  assert.ok(mayBeGroupMeeting('Set up a meeting with all the executives tomorrow at 10'));
  assert.ok(mayBeGroupMeeting('Call a town hall for everyone at Node 71 Finance'));
  assert.equal(mayBeGroupMeeting('How did the Helix review go?'), false);
  assert.equal(mayBeGroupMeeting('Thanks, that is all'), false);
});

test('the parser output is validated', () => {
  assert.deepEqual(parseGroupMeeting({isGroupMeeting: false}), {isGroupMeeting: false});
  assert.equal(parseGroupMeeting({isGroupMeeting: true, title: '', attendees: ['everyone']}), null);
  assert.equal(parseGroupMeeting({isGroupMeeting: true, title: 'Review', attendees: []}), null);
  const parsed = parseGroupMeeting({isGroupMeeting: true, title: 'Progress review', attendees: ['everyone'], startsAt: '', durationMinutes: 500});
  assert.equal(parsed.durationMinutes, 120);
  assert.equal(parseGroupMeeting({isGroupMeeting: true, title: 'x', attendees: ['everyone']}).durationMinutes, 45);
});

test('attendees resolve from everyone, a company, names and roles', () => {
  assert.deepEqual(resolveAttendees(['everyone'], staff).map(p => p.id), ['a', 'd', 'n']);
  assert.deepEqual(resolveAttendees(['company:Node 71 Finance'], staff).map(p => p.id), ['n']);
  assert.deepEqual(resolveAttendees(['Daniel Mercer', 'the CFO', 'Chief Operating Officer'], staff).map(p => p.id), ['d', 'n']);
  const many = Array.from({length: 15}, (_, i) => ({id: 'p' + i, name: 'P ' + i, title: 'T', company_name: 'C'}));
  assert.equal(resolveAttendees(['everyone'], many).length, MAX_MEETING_ATTENDEES);
});

test('a named time is kept; otherwise the next full hour at least an hour away', () => {
  const now = Date.parse('2026-12-28T13:34:00Z');
  assert.equal(meetingStart('2026-12-29T10:00:00+01:00', now), '2026-12-29T09:00:00.000Z');
  assert.equal(meetingStart('', now), '2026-12-28T15:00:00.000Z');
  assert.equal(meetingStart('2027-06-01T10:00:00Z', now), '2026-12-28T15:00:00.000Z'); // too far ahead
  assert.equal(meetingStart('2026-12-28T13:31:00Z', now), new Date(now).toISOString()); // "now"
});

test('texts are checked for a group meeting before the one-to-one calendar flow', () => {
  const world = readFileSync(new URL('../backend/src/world.mjs', import.meta.url), 'utf8');
  assert.ok(world.indexOf('routeGroupMeeting({user') < world.indexOf('handleChiefOfStaffCalendarRequest({user'));
  assert.match(world, /slice\(0,MAX_MEETING_ATTENDEES\)/);
  assert.match(readFileSync(new URL('../lib/auto-payroll.mjs', import.meta.url), 'utf8'), /operationKey: 'payroll-report:'/);
});

test('stale meeting requests lapse and the Chief of Staff never files one', async () => {
  const source = readFileSync(new URL('../lib/calendar-actions.mjs', import.meta.url), 'utf8');
  assert.match(source, /export const MEETING_REQUEST_EXPIRY_DAYS=7;/);
  assert.match(source, /SET status='expired'/);
  assert.match(source, /sender\.title===COORDINATOR_TITLE\)return null/);
  const room = readFileSync(new URL('../frontend/src/apps/board/Meeting.jsx', import.meta.url), 'utf8');
  assert.doesNotMatch(room, /Advisory votes do not authorize|conversational voice/);
});

// Seen live: Farah's "tomorrow morning" from Dec 31 was still a pending request on Jan 2,
// beside an older request of hers.
test('short-notice requests lapse in two days and only each person\'s newest stays open', async () => {
  const src = (await import('node:fs')).readFileSync('lib/calendar-actions.mjs', 'utf8');
  assert.match(src, /export const SHORT_NOTICE_REQUEST_EXPIRY_DAYS=2;/);
  const {SHORT_NOTICE_PATTERN} = await import('../lib/calendar-actions.mjs').catch(() => ({SHORT_NOTICE_PATTERN: src.match(/SHORT_NOTICE_PATTERN='([^']+)'/)[1].replace(/\\\\/g, '\\')}));
  const js = new RegExp(SHORT_NOTICE_PATTERN.replace(/\\m|\\M/g, '\\b'), 'i');
  assert.ok(js.test('I am free tomorrow morning'));
  assert.ok(js.test('Could we speak this afternoon?'));
  assert.ok(!js.test('How about next Tuesday at 10?'));
  // One statement on every state read; times come from when the message was sent.
  assert.equal((src.match(/UPDATE meeting_proposals p SET status='expired'/g) || []).length, 1);
  assert.match(src, /nm\.created_at>pm\.created_at/);
});

// Seen live: Aisha's Dec 30 "Thursday morning or Friday afternoon" still waited on the
// Chairman on Jan 2, after both days had passed.
test('a request naming this week’s days lapses once the last of them has passed', async () => {
  const {readFileSync} = await import('node:fs');
  const {BEYOND_THIS_WEEK_PATTERN} = await import('../lib/calendar-actions.mjs');
  const beyond = new RegExp(BEYOND_THIS_WEEK_PATTERN.replaceAll('\\m', '\\b').replaceAll('\\M', '\\b'), 'i');
  // Pinned to a date or the next week: left to the week-long expiry.
  for (const text of ['Could we meet next Thursday?', 'Tuesday 5 Jan works', 'How about Friday 1/8?']) assert.ok(beyond.test(text), text);
  for (const text of ['Thursday morning or Friday afternoon?', 'I can do Monday at 10']) assert.ok(!beyond.test(text), text);
  const source = readFileSync(new URL('../lib/calendar-actions.mjs', import.meta.url), 'utf8');
  assert.match(source, /p\.proposal_text !~\* \$5 AND \(\$\{SENT_AT\}\)::date\+\$\{DAYS_TO_LAST_NAMED_WEEKDAY\}\+1<=now\(\)::date/);
});

// His steer (Jan 2): a request whose time has gone should stay in view, as it would on a
// real phone, not vanish, and it should no longer sit as something waiting on him.
test('a lapsed request stays in the Calendar as past, and Amara can ask for new times', async () => {
  const {readFileSync} = await import('node:fs');
  const {LAPSED_REQUEST_VISIBLE_DAYS} = await import('../lib/calendar-actions.mjs');
  assert.ok(Number.isInteger(LAPSED_REQUEST_VISIBLE_DAYS) && LAPSED_REQUEST_VISIBLE_DAYS > 7);
  const actions = readFileSync(new URL('../lib/calendar-actions.mjs', import.meta.url), 'utf8');
  assert.match(actions, /OR \(p\.status='expired' AND \$\{SENT_AT\}>now\(\)/);
  assert.match(actions, /lapsed:p\.status==='expired'/);
  // Reviving it clears a time he picked earlier and tells Amara the old times have gone.
  assert.match(actions, /SET chairman_preferred_start_at=NULL/);
  assert.match(actions, /The times in it have passed without a reply, so ask for new ones/);
  // After Amara's report, the request's own old times no longer expire it.
  assert.match(actions, /p\.status='awaiting-chairman' AND \$\{SENT_AT\}<now\(\)-\(\$3::int/);
  const calendar = readFileSync(new URL('../frontend/src/apps/calendar/Calendar.jsx', import.meta.url), 'utf8');
  assert.match(calendar, /const proposals = allProposals\.filter\(p => !p\.lapsed\)/);
  assert.match(calendar, /Past requests/);
  assert.match(calendar, /Ask Amara for new times/);
  // A lapsed request never counts as waiting on him on the home screen.
  const home = readFileSync(new URL('../frontend/src/shell/home-data.js', import.meta.url), 'utf8');
  assert.match(home, /\['awaiting-chairman', 'needs-chairman'\]\.includes\(p\.status\)/);
});
