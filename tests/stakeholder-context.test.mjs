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
