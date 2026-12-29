import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {MEETING_BUSY_WAIT_MS, MEETING_MAX_WAITS} from '../lib/meeting-session.mjs';
import {MEETING_DISCUSSION_CHARS, buildMeetingPrompt} from '../lib/meeting-rules.mjs';

const world = readFileSync('backend/src/world.mjs', 'utf8');
const flow = readFileSync('workflows/meeting-round.js', 'utf8');
const session = readFileSync('lib/meeting-session.mjs', 'utf8');

test('a busy round pauses durably and resumes with the same speaker, then gives up gracefully', () => {
  assert.match(flow, /"use workflow"/);
  assert.match(flow, /"use step"/);
  assert.match(flow, /await sleep\(result\.waitMs\)/);
  assert.match(flow, /return runRoundStep\(roundId,userId,false\)/);
  assert.ok(MEETING_BUSY_WAIT_MS >= 10_000 && MEETING_BUSY_WAIT_MS * MEETING_MAX_WAITS <= 10 * 60_000);
});

test('only an empty answer (every provider busy) pauses; a junk answer is still skipped', () => {
  assert.match(world, /if\(reply===null&&deferWhenBusy\)\{/);
  assert.match(world, /const parsed=parseMeetingReply\(reply,\{allowInterjection\}\);if\(!parsed\)continue;/);
});

test('a paused round is protected from the recovery sweep and the pause is not a crash', () => {
  const park = session.slice(session.indexOf('export async function parkMeetingWorker'), session.indexOf('export async function recoverMeetingRounds'));
  assert.match(park, /status='pending'/);
  assert.match(park, /worker_lease_until=now\(\)\+make_interval\(secs=>\$4\)/);
  assert.match(park, /worker_attempts=greatest\(worker_attempts-1,0\)/);
  assert.match(park, /worker_token=\$3 AND status='running'/);
});

test('a meeting turn carries a slim briefing and no duplicate of the discussion', () => {
  assert.match(world, /,meeting:true\}\);/);
  assert.match(world, /if\(meeting\)Object\.assign\(needs,\{news:false,relationships:false\}\);/);
  assert.match(world, /includeDesk:!meeting/);
  assert.match(world, /const historyText=meeting\?'\(see the meeting discussion below\)'/);
});

test('the meeting discussion keeps only its latest part', () => {
  const history = Array.from({length: 40}, (_, i) => ({speaker: 'P' + i, message: 'x'.repeat(300)}));
  const prompt = buildMeetingPrompt({meetingTitle: 'T', empireName: 'E', person: {id: 'a', name: 'A', title: 'CFO'}, attendees: [], history});
  assert.ok(prompt.length < MEETING_DISCUSSION_CHARS + 2000);
  assert.match(prompt, /P39/);
  assert.doesNotMatch(prompt, /P0:/);
});
