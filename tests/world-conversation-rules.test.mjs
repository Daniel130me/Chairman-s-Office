import test from 'node:test';import assert from 'node:assert/strict';import {nextConversationParticipant} from '../lib/world-conversation-rules.mjs';
const people=[{contact_id:'a',name:'Amara'},{contact_id:'b',name:'CFO'},{contact_id:'c',name:'Legal'}];
test('first group response starts with the first participant',()=>{assert.equal(nextConversationParticipant(people,[{sender_contact_id:null}]),people[0]);});
test('group responses rotate after the most recent character, ignoring Chairman messages',()=>{assert.equal(nextConversationParticipant(people,[{sender_contact_id:'a'},{sender_contact_id:null}]),people[1]);assert.equal(nextConversationParticipant(people,[{sender_contact_id:'a'},{sender_contact_id:'b'},{sender_contact_id:null}]),people[2]);});
test('group response order wraps and supports one participant',()=>{assert.equal(nextConversationParticipant(people,[{sender_contact_id:'c'},{sender_contact_id:null}]),people[0]);assert.equal(nextConversationParticipant([people[0]],[{sender_contact_id:'a'}]),people[0]);});
test('invalid or removed participants do not break speaker selection',()=>{assert.equal(nextConversationParticipant([],[]),null);assert.equal(nextConversationParticipant(people,[{sender_contact_id:'removed'},{sender_contact_id:null}]),people[0]);});

// Seen live: Nadia answered the group with a numbered three-point plan after Tunde did.
test('a group reply reads as a text: no list markers, at most four sentences', async () => {
  const {groupChatText, GROUP_REPLY_MAX_SENTENCES} = await import('../lib/world-conversation-rules.mjs');
  const shown = groupChatText('Three things:\n1. Finish the server case by Tuesday.\n2) Check cash with Daniel\n- Meet the engineers. Hear them out. Then act. Then report.');
  assert.equal(GROUP_REPLY_MAX_SENTENCES, 4);
  assert.doesNotMatch(shown, /\n|(^|\s)(\d[.)]|-)\s/);
  assert.equal(shown, 'Three things: Finish the server case by Tuesday. Check cash with Daniel. Meet the engineers. Hear them out.');
  assert.equal(groupChatText('Agreed, I will send it tonight.'), 'Agreed, I will send it tonight.');
  assert.equal(groupChatText('USD 4.5 million is fine. Go ahead.'), 'USD 4.5 million is fine. Go ahead.');
});

// Seen live: Nadia repeated Tunde's answer almost word for word.
test('the next person in a group is told who already answered the Chairman', async () => {
  const {earlierGroupAnswersRule} = await import('../lib/world-conversation-rules.mjs');
  const history = [
    {sender_contact_id: null, sender_name: 'Chairman', body: 'Earlier question'},
    {sender_contact_id: 'n', sender_name: 'Nadia Mensah', body: 'Old answer'},
    {sender_contact_id: null, sender_name: 'Chairman', body: 'Helix is after our engineers.'},
    {sender_contact_id: 't', sender_name: 'Tunde Adebayo', body: 'Plan'}
  ];
  const rule = earlierGroupAnswersRule(history);
  assert.match(rule, /^Tunde Adebayo already answered this\. Do not restate/);
  assert.doesNotMatch(rule, /Nadia/);
  assert.equal(earlierGroupAnswersRule(history.slice(0, 3)), '');
  assert.equal(earlierGroupAnswersRule(undefined), '');
});

// Seen live: Daniel's trimmed reply ended on "A second risk is the system-availability you mentioned, Nadia."
test('a trimmed reply never ends on a sentence that only sets up the next point', async () => {
  const {groupChatText} = await import('../lib/world-conversation-rules.mjs');
  const {keepSpokenSentences} = await import('../lib/meeting-rules.mjs');
  assert.equal(groupChatText('Liquidity is the risk. Invoices may settle late. I will run the numbers Sunday. A second risk is the system you mentioned, Nadia. It could hang.'),
    'Liquidity is the risk. Invoices may settle late. I will run the numbers Sunday.');
  assert.equal(keepSpokenSentences('Cash is fine. Payroll is covered. Another risk is Helix. It is poaching.'), 'Cash is fine. Payroll is covered.');
  assert.equal(keepSpokenSentences('Cash is fine. Payroll is covered. The second point: Helix. More.'), 'Cash is fine. Payroll is covered.');
  // A reply that ends naturally keeps every word, even a closing "Another risk is Helix."
  assert.equal(keepSpokenSentences('Cash is fine. Payroll is covered. Another risk is Helix.'), 'Cash is fine. Payroll is covered. Another risk is Helix.');
  // Never trims down to nothing.
  assert.equal(keepSpokenSentences('Also worth saying. Second point here. Third one. Fourth.', 1), 'Also worth saying.');
});
