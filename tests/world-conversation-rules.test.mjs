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
