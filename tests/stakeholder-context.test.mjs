import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {chairmanContact, messageTitle, STAKEHOLDER_CONTEXT_RULES} from '../lib/stakeholder-context.mjs';

test('says plainly whether the Chairman has ever written, and when last', () => {
  assert.deepEqual(chairmanContact([{direction: 'incoming', created_at: '2026-11-29T03:54:51Z'}]),
    {chairman_has_written: false, chairman_last_wrote_at: null});
  assert.deepEqual(chairmanContact([
    {direction: 'outgoing', created_at: '2026-12-01T10:00:00Z'},
    {direction: 'incoming', created_at: '2026-12-02T10:00:00Z'},
    {direction: 'outgoing', created_at: '2026-12-03T10:00:00Z'}
  ]), {chairman_has_written: true, chairman_last_wrote_at: '2026-12-03T10:00:00Z'});
  assert.equal(chairmanContact().chairman_has_written, false);
});

test('a fresh message is never titled as a reply', () => {
  assert.equal(messageTitle('Re: Compliance meeting availability', false), 'Compliance meeting availability');
  assert.equal(messageTitle('RE:  Fwd: Rates', false), 'Rates');
  assert.equal(messageTitle('Re:', false), '');
  assert.equal(messageTitle('Re: Compliance meeting availability', true), 'Re: Compliance meeting availability');
  assert.equal(messageTitle('Quarterly outlook', false), 'Quarterly outlook');
});

test('stakeholders see their own dealings with his people, and are told not to fake a reply', () => {
  const src = readFileSync('lib/stakeholder-world.mjs', 'utf8');
  assert.ok(src.includes('own_conversations') && src.includes('own_memories') && src.includes('...chairmanContact(history)'));
  assert.ok(src.includes('STAKEHOLDER_CONTEXT_RULES') && src.includes('PRESENT_MOMENT_RULE'));
  assert.ok(src.includes("sensitivity<>'restricted'"));
  assert.match(STAKEHOLDER_CONTEXT_RULES, /never thank him for reaching out/);
});

test('a stakeholder must greet the Chairman by his own name or a title', async () => {
  const {greetedName, greetsSomeoneElse} = await import('../lib/stakeholder-context.mjs');
  assert.equal(greetedName('Hi Samuel, sorry I missed our call.'), 'Samuel');
  assert.equal(greetedName('I am writing about the tender.'), null);
  assert.ok(greetsSomeoneElse('Hi Samuel, quick one.', 'Oluwagbenga'));
  assert.ok(!greetsSomeoneElse('Hi Oluwagbenga, quick one.', 'Oluwagbenga'));
  assert.ok(!greetsSomeoneElse('Dear Mr. Chairman, quick one.', 'Oluwagbenga'));
  assert.ok(!greetsSomeoneElse('Good morning Chairman, quick one.', 'Oluwagbenga'));
  assert.ok(!greetsSomeoneElse('Hi Samuel,', ''));   // name unknown: no check
});

test('a stakeholder may not refer to a call that never happened', async () => {
  const {claimsPastCall} = await import('../lib/stakeholder-context.mjs');
  const {parseStakeholderDecision} = await import('../lib/stakeholder-world.mjs');
  assert.ok(claimsPastCall('Sorry I missed our 15:00 call.'));
  assert.ok(claimsPastCall('Following up on our meeting last week.'));
  assert.ok(!claimsPastCall('Could we set up a call this week?'));
  const raw = {decision: 'contact', reason: 'r', title: 'Reschedule', channel: 'message', message: 'Hi Oluwagbenga, sorry I missed our 15:00 call. Can we pick a new time?'};
  assert.equal(parseStakeholderDecision(raw, {chairmanName: 'Oluwagbenga', callsWithChairman: []}), null);
  assert.ok(parseStakeholderDecision(raw, {chairmanName: 'Oluwagbenga', callsWithChairman: [{status: 'missed'}]}));
  assert.equal(parseStakeholderDecision({...raw, message: 'Hi Samuel, can we talk this week?'}, {chairmanName: 'Oluwagbenga', callsWithChairman: []}), null);
});

test('news calls asking for his direction come only from his own people', () => {
  const src = readFileSync('lib/world-engine.mjs', 'utf8');
  assert.ok(src.includes("const c=owner?.kind==='internal'?owner:t&&chief;"));
});

test('a stakeholder may not write about themselves as someone else', async () => {
  const {speaksOfSelf} = await import('../lib/stakeholder-context.mjs');
  const ruth = {name: 'Ruth Mensah', kind: 'regulator', title: 'Commissioner'};
  assert.ok(speaksOfSelf('Oluwagbenga, the regulator suggested three times. Tuesday works, so I can lock it in with Ruth.', ruth));
  assert.ok(speaksOfSelf('Ruth will confirm shortly.', ruth));
  assert.ok(!speaksOfSelf('Nadia Mensah and I spoke; Tuesday works for me.', ruth));
  assert.ok(!speaksOfSelf('Oluwagbenga, Tuesday 5 Jan at 10:00 works for me.\nRuth', ruth));
  assert.ok(!speaksOfSelf('Oluwagbenga, I can do Tuesday 5 Jan at 10:00.', ruth));
  const src = readFileSync('lib/world-engine.mjs', 'utf8');
  assert.ok(src.includes('AND character_goal_id IS NULL AND NOT agency_managed'));
});
