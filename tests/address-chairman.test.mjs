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

// Seen live: Elena Moretti (a friend, founder of Moretti Ventures) spoke of "our
// payment-processing architecture" as if she worked for the Chairman.
test('outsiders speak for their own firm; only staff say "we" about his group', async () => {
  const {affiliationRule, STAFF_KIND} = await import('../lib/human-voice.mjs');
  const outsider = affiliationRule({kind: 'friend', company: 'Moretti Ventures'}, 'Node 71 Group');
  assert.match(outsider, /^You do not work for Node 71 Group or the Chairman; you are with Moretti Ventures\./);
  assert.match(outsider, /"We" and "our" mean Moretti Ventures/);
  assert.match(outsider, /never claim you were briefed/);
  const staff = affiliationRule({kind: STAFF_KIND, company: 'Node 71 Technology Limited'}, 'Node 71 Group');
  assert.match(staff, /^You work for Node 71 Group/);
  assert.doesNotMatch(staff, /do not work/);
  assert.match(affiliationRule({kind: 'rival'}), /you are with your own firm/);
  const fs = await import('node:fs');
  assert.match(fs.readFileSync('backend/src/world.mjs', 'utf8'), /affiliationRule\(contact,world\.name\)/);
  assert.equal(fs.readFileSync('lib/missed-call-messages.mjs', 'utf8').match(/affiliationRule\(contact\)/g).length, 2);
  assert.match(fs.readFileSync('lib/autonomous-communications.mjs', 'utf8'), /affiliationRule\(speaker\)/);
});

// Seen live in Amara's messages on Jan 2.
test('Chief of Staff wording: right way round, no self-quoting, names who is waiting', async () => {
  const {callerSideFollowup} = await import('../lib/voicemail-rules.mjs');
  const {colleagueCallReportText, waitingOnYouReply} = await import('../lib/human-voice.mjs');
  assert.equal(callerSideFollowup('Hi, missed your call about the morning briefing.'), 'Hi, tried to catch you about the morning briefing.');
  assert.equal(callerSideFollowup('Sorry, I missed your call earlier.'), 'I tried to catch you earlier.');
  assert.equal(callerSideFollowup('Missed your call. Ring me.'), 'Tried to catch you. Ring me.');
  assert.equal(callerSideFollowup('Tried you twice, call me back.'), 'Tried you twice, call me back.');
  const recap = colleagueCallReportText({recipientName: 'Farah Nasser', outcome: 'completed', recipientLastWords: 'Farah sent three slots (WAT): Mon 4 Jan 10:00.'});
  assert.equal(recap, 'Just spoke to Farah. Farah sent three slots (WAT): Mon 4 Jan 10:00.');
  assert.match(colleagueCallReportText({recipientName: 'Ruth Mensah', outcome: 'completed', recipientLastWords: 'Tuesday works.'}), /Ruth said: “Tuesday works\.”/);
  assert.equal(waitingOnYouReply(['Farah Nasser', 'Ruth Mensah']), 'Farah and Ruth are both waiting on a time from you. Which one do you mean?');
  assert.equal(waitingOnYouReply(['Dr. Elena Kovács', 'Farah Nasser', 'Ruth Mensah']), 'Elena, Farah and Ruth are all waiting on a time from you. Which one do you mean?');
});

// Seen live: Omar Haddad (Helix, a competitor) offered to model a retention package for
// the Chairman's own engineers.
test('a rival is told he competes with the group and never advises the Chairman', async () => {
  const {affiliationRule} = await import('../lib/human-voice.mjs');
  const rule = affiliationRule({kind: 'competitor', company: 'Helix Industrial Systems'}, 'Node 71 Group');
  assert.match(rule, /You compete with Node 71 Group: you pursue Helix Industrial Systems’s interests/);
  assert.match(rule, /never advise him on how to beat you/);
  assert.doesNotMatch(affiliationRule({kind: 'friend', company: 'Moretti Ventures'}, 'Node 71 Group'), /compete/);
});

// Seen live after the fix: asked who briefed her, Elena invented "your security and
// operations team" to stay consistent with an earlier insider claim.
test('an outsider corrects an earlier insider claim instead of inventing a source', async () => {
  const {affiliationRule} = await import('../lib/human-voice.mjs');
  assert.match(affiliationRule({kind: 'friend', company: 'Moretti Ventures'}, 'Node 71 Group'), /say plainly now that you had not, rather than inventing who briefed you/);
});

// Seen live: Aisha answered the Chairman's "Okay" with "Okay." A real person lets it rest.
test('a bare closing text after a plain update is left unanswered', async () => {
  const {isClosingText} = await import('../lib/human-voice.mjs');
  const update = 'I will reach out to her shortly and update you once it’s done.';
  assert.equal(isClosingText('Okay', update), true);
  assert.equal(isClosingText('Thanks!', update), true);
  assert.equal(isClosingText('ok, thanks 👍', update), true);
  // An answer or a go-ahead is not a closing.
  assert.equal(isClosingText('Okay', 'Shall I send the deck over?'), false);
  assert.equal(isClosingText('ok', 'I can book 10am with Farah if you like.'), false);
  assert.equal(isClosingText('Okay', 'Let me know which slot works.'), false);
  // More than a closing, or nothing to close.
  assert.equal(isClosingText('Okay, and what about the payroll?', update), false);
  assert.equal(isClosingText('Okay', null), false);
  assert.equal(isClosingText('', update), false);
});

test('the text route reads a closing without asking anyone to reply', async () => {
  const {readFileSync} = await import('node:fs');
  const source = readFileSync(new URL('../backend/src/world.mjs', import.meta.url), 'utf8');
  assert.match(source, /channel==='chat'&&!sourceCallId&&isClosingText\(/);
  assert.match(source, /SET reply_expected=false WHERE id=\$1 AND user_id=\$2/);
});

// Seen live: a safety regulator's text read "Good evening, chairman. i wanted to quickly
// touch base… let me know… thanks." A phone keyboard would have capitalised it.
test('a text reads as a phone keyboard would have left it', async () => {
  const {phoneCapitalisation} = await import('../lib/human-voice.mjs');
  assert.equal(phoneCapitalisation('Good evening. i wanted to touch base. i’m reviewing it. let me know. thanks.'),
    'Good evening. I wanted to touch base. I’m reviewing it. Let me know. Thanks.');
  assert.equal(phoneCapitalisation("so i'll do it (i think)"), "so I'll do it (I think)");
  // Abbreviations are not sentence ends, and careful text is left as it is.
  assert.equal(phoneCapitalisation('Priced in U.S. dollars. i think so'), 'Priced in U.S. dollars. I think so');
  assert.equal(phoneCapitalisation('I said it. fine.'), 'I said it. fine.');
  assert.equal(phoneCapitalisation('iPhone and Wi-Fi are fine.'), 'iPhone and Wi-Fi are fine.');
});

// Seen live: a regulator held the Chairman to "the 5 January alignment call" that was never
// booked, because her own earlier text had spoken of it.
test('every briefing says what is really booked with the Chairman', async () => {
  const {readFileSync} = await import('node:fs');
  const world = readFileSync(new URL('../backend/src/world.mjs', import.meta.url), 'utf8');
  assert.match(world, /attendees \? \$2::text\s+AND status IN \('confirmed','tentative'\) AND ends_at>now\(\)/);
  assert.match(world, /FROM invites\s+WHERE user_id=\$1 AND contact_id=\$2::text::uuid AND status='pending' AND due_at>now\(\)/);
  assert.match(world, /If earlier messages speak of one that is not, it was never booked: say it still needs a time, and never hold him to it\./);
  assert.match(world, /bookedRule\(bookedWithChairman,world\.timezone\)/);
});
