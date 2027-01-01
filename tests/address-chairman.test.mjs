import test from 'node:test';
import assert from 'node:assert/strict';
import {ADDRESS_CHAIRMAN_RULE, HUMAN_VOICE_RULES} from '../lib/human-voice.mjs';
import {buildMeetingPrompt} from '../lib/meeting-rules.mjs';

// People speak to the Chairman as "you": found in a live meeting where an executive
// told him "so the Chairman can approve any adjustments".
test('every character prompt that uses the human voice rules speaks to him as you', () => {
  assert.ok(HUMAN_VOICE_RULES.includes(ADDRESS_CHAIRMAN_RULE));
  assert.match(ADDRESS_CHAIRMAN_RULE, /address him directly as "you"/);
  assert.match(ADDRESS_CHAIRMAN_RULE, /Only say "the Chairman" when you are talking about him to someone else/);
});

test('a boardroom reply knows he is in the room', () => {
  const prompt = buildMeetingPrompt({
    meetingTitle: 'Quick Q1 priorities check',
    empireName: 'Test',
    person: {id: 'a', name: 'Amara Okafor', title: 'Chief of Staff', temperament: 'calm', agenda: 'cash plan'},
    attendees: [{id: 'a', name: 'Amara Okafor', title: 'Chief of Staff'}, {id: 'd', name: 'Daniel Mercer', title: 'Group CFO'}],
    history: [{speaker: 'Chairman', message: 'What do you need from me?'}]
  });
  assert.match(prompt, /The Chairman is in the room/);
  assert.match(prompt, /say you, not the Chairman/);
});

// Seen live on the ringing screen: "Chairman must evaluate talent retention strategies…", cut mid-word.
test('a caller gives their reason in their own words, cut only at a word', async () => {
  const {CALL_REASON_RULE, CALL_REASON_MAX} = await import('../lib/human-voice.mjs');
  const {clipText} = await import('../lib/event-notifications.mjs');
  assert.match(CALL_REASON_RULE, /first-person voice, addressing him as "you"/);
  assert.match(CALL_REASON_RULE, /Never a summary, never "Chairman must…"/);
  const long = 'Chairman must evaluate talent retention strategies, adjust compensation frameworks to counter FX and inflation headwinds, and decide on potential counter-offers or accelerated hiring';
  const clipped = clipText(long, CALL_REASON_MAX);
  assert.ok(clipped.length <= CALL_REASON_MAX);
  assert.match(clipped, /\w…$/);
  assert.doesNotMatch(clipped, /hiri…$/);
  for (const file of ['lib/market-engine.mjs', 'lib/autonomous-communications.mjs']) {
    const src = (await import('node:fs')).readFileSync(file, 'utf8');
    assert.match(src, /CALL_REASON_RULE/);
    assert.match(src, /clipText\([a-z]+\.callReason,CALL_REASON_MAX\)/);
  }
});

// Seen live in a group chat: only the first person answered while background providers were
// spent, the second "Happy New Year" of the day, a numbered plan, and one chief taking on the CFO's task.
test('group chats read like colleagues texting and every turn can reach the Chairman', async () => {
  const src = (await import('node:fs')).readFileSync('lib/autonomous-communications.mjs', 'utf8');
  const {GROUP_CHAT_RULE} = await import('../lib/autonomous-communications.mjs').catch(() => ({GROUP_CHAT_RULE: null}));
  const rule = GROUP_CHAT_RULE || src.match(/GROUP_CHAT_RULE='([^']+)'/)[1];
  assert.match(rule, /never a numbered or bulleted plan/);
  assert.match(rule, /Do not repeat a greeting or seasonal wish/);
  assert.match(rule, /Speak only for your own role/);
  assert.match(src, /repeating it\. '\+GROUP_CHAT_RULE\+'/);
  assert.match(src, /\{json:true,fallback:null,purpose:'text'\}\n \);\n const reply=typeof raw\?\.reply/);
});

// Seen live: a rival founder's missed call carried our own team's advice as his reason.
test("a rival's call reason is the rival's own, not our advice", async () => {
  const {RIVAL_CALLER_RULE} = await import('../lib/market-engine.mjs');
  assert.match(RIVAL_CALLER_RULE, /rival’s own contact, for the rival’s interest/);
  assert.match(RIVAL_CALLER_RULE, /never advice on how our side should respond/);
  const src = (await import('node:fs')).readFileSync('lib/market-engine.mjs', 'utf8');
  assert.match(src, /'\+CALL_REASON_RULE\+' '\+RIVAL_CALLER_RULE\+'/);
});
