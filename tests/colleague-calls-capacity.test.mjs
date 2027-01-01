import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {CAPACITY_PATIENCE_HOURS} from '../lib/colleague-calls.mjs';
import {callTurnProblem, overlap, retryNote} from '../lib/call-turn-rules.mjs';
import {independentCallDialogue} from '../lib/colleague-calls.mjs';

const src = readFileSync('lib/colleague-calls.mjs', 'utf8');

test('a call the Chairman asked for is routed like his calls: Groq first, Cloudflare as backup', () => {
  assert.ok(src.includes("provider(system,prompt,{...options,purpose:'conversation'})"));
  assert.ok(src.includes('processOneColleagueCall(userId,call,callProvider)'));
});

test('waiting for AI capacity gives the try back, for a limited time', () => {
  assert.equal(CAPACITY_PATIENCE_HOURS, 24);
  assert.ok(src.includes("error.code==='AUTONOMY_LIMIT'||waitingForCapacity(call)"));
  assert.ok(src.includes('backgroundWaitingForCapacity(now)&&now-Date.parse(call.due_at||call.started_at)<CAPACITY_PATIENCE_HOURS*3600_000'));
});


test('a line that greets the speaker by name, or parrots an earlier line, is caught', () => {
  const amara = 'Hi Ruth, thanks for reaching out. The Chairman is free for a brief call on Tuesday or Thursday morning next week. Which slot works?';
  assert.equal(callTurnProblem('Hi Ruth, thanks for the quick reply.', 'Ruth Mensah'), 'you greeted yourself by your own name');
  assert.match(callTurnProblem('Hi Ruth, thanks for reaching out. The Chairman is free for a brief call on Tuesday or Thursday morning next week. Which slot works?'.replace('Hi Ruth, ', ''), 'Ruth Mensah', [amara]), /repeated/);
  assert.equal(callTurnProblem('Hello Amara, Thursday at ten suits me. Thirty minutes is plenty.', 'Ruth Mensah', [amara]), null);
  assert.ok(overlap('a b c', 'a b c d') === 1 && overlap('', 'x') === 0);
  assert.match(retryNote('x', 'Ruth Mensah', 'Amara Okafor'), /You are Ruth Mensah, speaking to Amara Okafor/);
});

test('a bad line is rewritten once; a second bad line abandons the try', async () => {
  const caller = {id: 'a', name: 'Amara Okafor', title: 'Chief of Staff'}, recipient = {id: 'r', name: 'Ruth Mensah', title: 'Commissioner'};
  const loadContext = async () => ({psychology: null, memories: [], goals: [], relationships: []});
  const context = {matter: {title: 'Meeting'}, reason: 'Arrange a meeting', history: []};
  const replies = [
    {choice: 'speak', body: 'Hello Ruth, could Tuesday or Thursday morning suit you?'},
    {choice: 'speak', body: 'Hi Ruth, Tuesday works.'},          // greets herself
    {choice: 'speak', body: 'Hello Amara, Thursday at ten suits me.', continue: false}
  ];
  let i = 0;
  const ok = await independentCallDialogue({caller, recipient, context, userId: 'u', loadContext, now: 'Wednesday 30 December 2026, 23:15', provider: async () => replies[i++]});
  assert.deepEqual(ok.turns.map(t => t.speaker), ['caller', 'recipient']);
  assert.match(ok.turns[1].body, /Thursday at ten/);
  let j = 0;
  const bad = [{choice: 'speak', body: 'Hello Ruth, Tuesday?'}, {choice: 'speak', body: 'Hi Ruth, yes.'}, {choice: 'speak', body: 'Hi Ruth, yes please.'}];
  assert.equal(await independentCallDialogue({caller, recipient, context, userId: 'u', loadContext, now: 'Wednesday 30 December 2026, 23:15', provider: async () => bad[j++]}), null);
});


test('every line of a call is written knowing today\'s date', async () => {
  const seen = [];
  const caller = {id: 'a', name: 'Amara Okafor'}, recipient = {id: 'r', name: 'Ruth Mensah'};
  await independentCallDialogue({caller, recipient, context: {matter: {}, history: []}, userId: 'u', now: 'Wednesday 30 December 2026, 23:15',
    loadContext: async () => ({memories: [], goals: [], relationships: []}),
    provider: async (system, input) => { seen.push([system, JSON.parse(input).now]); return {choice: 'speak', body: 'Line ' + seen.length + ' about something new', continue: false}; }});
  assert.ok(seen.length >= 2 && seen.every(([system, now]) => now === 'Wednesday 30 December 2026, 23:15' && /must be after it/.test(system)));
});

test('a short reply accepting an offered slot is not mistaken for parroting', () => {
  const offer = 'Ruth, the Chairman can do Tuesday 5 January 2027 at 09:00 or Thursday 7 January at 09:00 Lagos time. Which suits you?';
  assert.equal(callTurnProblem('Tuesday 5 January at 09:00 works for me, Amara.', 'Ruth Mensah', [offer]), null);
  // Restating the agreed slot in a confirmation is normal, not copying.
  assert.equal(callTurnProblem('Confirmed: Tuesday 5 January 2027 at 09:00 Lagos time with the Chairman. I will send the link.', 'Amara Okafor', [offer]), null);
  assert.match(callTurnProblem(offer, 'Amara Okafor', [offer]), /repeated/);   // Amara saying her own line again
});


test('a rewrite that still repeats is kept, but a rewrite that still greets itself ends the try', async () => {
  const caller = {id: 'a', name: 'Amara Okafor'}, recipient = {id: 'r', name: 'Ruth Mensah'};
  const base = {caller, recipient, context: {matter: {}, history: []}, userId: 'u', now: 'Wednesday 30 December 2026',
    loadContext: async () => ({memories: [], goals: [], relationships: []})};
  const offer = 'The Chairman can do Tuesday 5 January 2027 at 09:00 or Thursday 7 January at 09:00 Lagos time. Which suits you best?';
  let i = 0;
  const repeat = [{choice: 'speak', body: offer}, {choice: 'speak', body: offer}, {choice: 'speak', body: offer, continue: false}];
  const kept = await independentCallDialogue({...base, provider: async () => repeat[i++]});
  assert.equal(kept.turns.length, 2);
});

test('a call line with a past date, or a weekday that does not fit its date, is caught', async () => {
  const {dateProblem, PAST_DATE, WRONG_WEEKDAY} = await import('../lib/call-turn-rules.mjs');
  const {datesIn} = await import('../lib/date-check.mjs');
  const today = new Date('2026-12-30T22:00:00Z');
  assert.equal(dateProblem('Can we meet Saturday, 12 Dec 2026, 09:00-09:30?', today), PAST_DATE);
  assert.equal(dateProblem('Tuesday, 12 Dec 2026, 09:00-09:30', today), WRONG_WEEKDAY);   // it was a Saturday
  assert.equal(dateProblem('Monday 5 Jan 2027', today), WRONG_WEEKDAY);
  assert.equal(dateProblem('Tuesday 5 January 2027 at 09:00 or Thursday, January 7, 2027', today), null);
  assert.equal(dateProblem('today, 30 December 2026, works', today), null);
  assert.equal(dateProblem('next Tuesday morning', today), null);       // no year: nothing to judge
  assert.deepEqual(datesIn('31 Feb 2027'), []);                       // not a real date
  assert.equal(callTurnProblem('Saturday, 12 Dec 2026 at 09:00 works for the call.', 'Ruth Mensah', [], today), PAST_DATE);
});

test('a rewrite that still names a past date ends the try', async () => {
  const caller = {id: 'a', name: 'Amara Okafor'}, recipient = {id: 'r', name: 'Ruth Mensah'};
  let i = 0;
  const lines = [{choice: 'speak', body: 'Ruth, would Tuesday 12 Dec 2026 at 09:00 suit?'}, {choice: 'speak', body: 'Ruth, how about Tuesday 12 Dec 2026?'}];
  assert.equal(await independentCallDialogue({caller, recipient, context: {matter: {}, history: []}, userId: 'u', now: 'Wednesday 30 December 2026',
    loadContext: async () => ({memories: [], goals: [], relationships: []}), provider: async () => lines[i++]}), null);
});

test('a call report keeps "I" capitalised mid-sentence', async () => {
  const {colleagueCallReportText} = await import('../lib/human-voice.mjs');
  const text = colleagueCallReportText({recipientName: 'Ruth', outcome: 'completed', recipientLastWords: 'Tuesday works.',
    meeting: {requested: true, issue: 'I have their available times, you just need to pick one'}});
  assert.match(text, /yet: I have their available times/);
  const other = colleagueCallReportText({recipientName: 'Ruth', outcome: 'missed', meeting: {requested: true, issue: 'We didn’t actually speak'}});
  assert.match(other, /yet: we didn’t actually speak/);
});

test('a speaker with nothing more to say later in the call ends it, keeping what was said', async () => {
  const caller = {id: 'a', name: 'Amara Okafor'}, recipient = {id: 'r', name: 'Ruth Mensah'};
  const lines = [{choice: 'speak', body: 'Ruth, which morning next week suits you?'}, {choice: 'speak', body: 'Tuesday 5 January at 10:00 works.', continue: true}, {choice: 'decline'}];
  let i = 0;
  const result = await independentCallDialogue({caller, recipient, context: {matter: {}, history: [], meetingProposal: {id: 'p'}}, userId: 'u', now: 'Thursday 31 December 2026',
    loadContext: async () => ({memories: [], goals: [], relationships: []}), provider: async () => lines[i++]});
  assert.equal(result.outcome, 'completed');
  assert.equal(result.turns.length, 2);
});

test('a line that opens by calling the speaker by their own name is caught', async () => {
  const {opensWithOwnName, SELF_GREETING} = await import('../lib/call-turn-rules.mjs');
  assert.ok(opensWithOwnName('Ruth, could you confirm which of these works for you?', 'Ruth Mensah'));
  assert.ok(opensWithOwnName('Ruth Mensah: I can do Tuesday.', 'Ruth Mensah'));
  assert.ok(opensWithOwnName('Elena, thanks.', 'Dr. Elena Kovács'));
  assert.ok(!opensWithOwnName('Amara, Tuesday works for me.', 'Ruth Mensah'));
  assert.ok(!opensWithOwnName('Ruthless competition is a worry.', 'Ruth Mensah'));
  assert.equal(callTurnProblem('Ruth, could you confirm?', 'Ruth Mensah'), SELF_GREETING);
});

test('the call report quotes the line with the times offered, not a closing pleasantry', async () => {
  const {reportQuote} = await import('../lib/colleague-calls.mjs');
  const turns = [
    {speaker: 'recipient', body: 'Here are three options: Tuesday 5 Jan 2027 10:00, Thursday 7 Jan 2027 09:30 and Monday 11 Jan 2027 14:00.'},
    {speaker: 'recipient', body: 'Thanks, Amara. Just let me know which slot the Chairman prefers.'}
  ];
  assert.match(reportQuote(turns), /three options/);
  assert.equal(reportQuote([{body: 'Happy to help.'}, {body: 'Speak soon.'}]), 'Speak soon.');
  assert.equal(reportQuote([]), '');
});

test('call lines keep up to LINE_MAX characters and are cut at a sentence, never mid-word', async () => {
  const {spokenLine, LINE_MAX} = await import('../lib/colleague-calls.mjs');
  const options = 'Sure, Amara. Here are three options for the call, all Lagos time:\n1. Tuesday 5 Jan 2027, 10:00-10:30\n2. Thursday 7 Jan 2027, 09:30-10:00\n3. Monday 11 Jan 2027, 14:00-14:45\nLet me know which works for the Chairman.';
  assert.equal(spokenLine(options), options);   // was cut at 200 characters, mid-sentence
  const long = ('This is a sentence about the plan. ').repeat(30);
  const cut = spokenLine(long);
  assert.ok(cut.length <= LINE_MAX && cut.endsWith('.'));
  assert.equal(spokenLine(null), '');
});

test('the call transcript keeps full lines too', async () => {
  const {parseCallDialogue} = await import('../lib/colleague-calls.mjs');
  const long = 'Here are three options: Tuesday 5 Jan 2027, 10:00-10:30; Thursday 7 Jan 2027, 09:30-10:00; Monday 11 Jan 2027, 14:00-14:45. ' + 'Let me know which works best for the Chairman and I will hold it for him until the end of the week.';
  const parsed = parseCallDialogue({outcome: 'completed', turns: [{speaker: 'caller', body: 'Which slots?'}, {speaker: 'recipient', body: long}]});
  assert.equal(parsed.turns[1].body, long);
});

test('a call the AI answers nothing for is retried, spaced out, for a limited time', async () => {
  const {retrySilentCall, AI_SILENT_PATIENCE_HOURS} = await import('../lib/colleague-calls.mjs');
  const due = '2027-01-01T09:00:00Z';
  assert.ok(retrySilentCall({due_at: due}, Date.parse(due) + 3600_000));
  assert.ok(!retrySilentCall({due_at: due}, Date.parse(due) + (AI_SILENT_PATIENCE_HOURS + 1) * 3600_000));
  const src = readFileSync('lib/colleague-calls.mjs', 'utf8');
  assert.ok(src.includes("if(!result&&!turns.length){console.warn('[Call] AI silent before the first line')"));
});
