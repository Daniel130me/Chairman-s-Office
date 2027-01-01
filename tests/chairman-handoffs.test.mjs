import test from 'node:test';
import assert from 'node:assert/strict';
import {
  mayContainHandoff, parseHandoffIntent, parseHandoffReport, isSelfReference, reportDelayMinutes,
  describeHandoffFor, handoffContextText, handoffConfirmationNote, ageLabel,
  DEFAULT_REPORT_MINUTES, MAX_REPORT_MINUTES
} from '../lib/chairman-handoff-rules.mjs';
import {chairmanView, chairmanSeesEvent, chairmanPushKinds} from '../lib/chairman-visibility.mjs';

const amara = 'a0000000-0000-0000-0000-000000000001';
const daniel = 'd0000000-0000-0000-0000-000000000002';
const omar = 'o0000000-0000-0000-0000-000000000003';
const now = Date.parse('2026-12-28T12:00:00Z');
const base = {
  created_at: '2026-12-28T11:30:00Z', instruction: 'Look into the Helix offer', status: 'open', report_back: true,
  assignee_id: daniel, assignee_name: 'Daniel Mercer', assignee_title: 'Group CFO',
  relayed_by_id: amara, relayer_name: 'Amara Okafor', counterpart_id: null, counterpart_name: null
};

test('the prefilter catches the ways the Chairman hands work over, and skips small talk', () => {
  for (const text of [
    'Have the CFO look into the Helix numbers and get back to me',
    'Please talk to my CFO about it',
    'Handle this and update me',
    'Tell Daniel to deal with it',
    'Get Nadia to sort this out'
  ]) assert.equal(mayContainHandoff(text), true, text);
  for (const text of ['Good morning', 'How are we doing on cash?', 'Thanks, that is clear'])
    assert.equal(mayContainHandoff(text), false, text);
});

test('the parsed intent is validated; unusable output is rejected so the next provider is tried', () => {
  assert.deepEqual(parseHandoffIntent({action: 'none'}), {action: 'none'});
  assert.deepEqual(parseHandoffIntent({action: 'callback', assignee: 'David'}), {action: 'callback'});
  assert.equal(parseHandoffIntent({action: 'work', assignee: '', task: 'Review'}), null);
  assert.equal(parseHandoffIntent({action: 'referral', assignee: 'CFO', task: 'Discuss the offer'}), null, 'referral needs a counterpart');
  assert.equal(parseHandoffIntent({action: 'promote', assignee: 'CFO', task: 'x'}), null);
  assert.deepEqual(
    parseHandoffIntent({action: 'work', assignee: 'CFO', task: '  Review the Helix   offer ', reportInMinutes: 10}),
    {action: 'work', assignee: 'CFO', counterpart: '', task: 'Review the Helix offer', reportBack: true, reportInMinutes: 10}
  );
  assert.equal(parseHandoffIntent({action: 'work', assignee: 'CFO', task: 'Review', reportInMinutes: 99999}).reportInMinutes, MAX_REPORT_MINUTES);
  assert.equal(parseHandoffIntent({action: 'work', assignee: 'CFO', task: 'Review', reportInMinutes: -4}).reportInMinutes, null);
  assert.equal(parseHandoffIntent({action: 'work', assignee: 'CFO', task: 'Review', reportBack: false}).reportBack, false);
});

test('"you" means the person being messaged; named people are not self references', () => {
  for (const label of ['you', 'Yourself', 'this-contact']) assert.equal(isSelfReference(label), true, label);
  for (const label of ['CFO', 'Daniel Mercer', 'your team']) assert.equal(isSelfReference(label), false, label);
});

test('report timing uses the named time or a short default per kind', () => {
  assert.equal(reportDelayMinutes('work', null), DEFAULT_REPORT_MINUTES.work);
  assert.equal(reportDelayMinutes('referral', undefined), DEFAULT_REPORT_MINUTES.referral);
  assert.equal(reportDelayMinutes('work', 15), 15);
  assert.equal(reportDelayMinutes('work', 1e9), MAX_REPORT_MINUTES);
});

test('a report must be substantive', () => {
  assert.equal(parseHandoffReport({report: 'Done.'}), null);
  assert.deepEqual(parseHandoffReport({report: 'I spoke with Omar; they want 80 million, I think it is worth 70.', callChairman: false}),
    {report: 'I spoke with Omar; they want 80 million, I think it is worth 70.', callChairman: false});
  assert.equal(parseHandoffReport({report: 'I spoke with Omar; they want 80 million, I think it is worth 70.'}).callChairman, true);
});

test('each person sees the handoff from their own side, so nobody says they know nothing', () => {
  const forDaniel = describeHandoffFor(base, daniel, now);
  assert.match(forDaniel, /^\[30 minutes ago\] The Chairman gave you this to handle \(passed on by Amara Okafor\): Look into the Helix offer\./);
  assert.match(forDaniel, /still owe him a report back/);
  const forAmara = describeHandoffFor(base, amara, now);
  assert.match(forAmara, /You passed the Chairman’s instruction to Daniel Mercer \(Group CFO\)/);
  assert.match(forAmara, /has not reported back yet/);
  const referral = {...base, kind: 'referral', relayed_by_id: null, relayer_name: null, counterpart_id: omar, counterpart_name: 'Omar Haddad', counterpart_company: 'Helix'};
  assert.match(describeHandoffFor(referral, omar, now), /The Chairman referred you to Daniel Mercer \(Group CFO\)/);
  assert.match(describeHandoffFor(referral, daniel, now), /This involves Omar Haddad \(Helix\), and you are to speak with them/);
  assert.equal(describeHandoffFor(base, omar, now), '', 'someone not involved sees nothing');
});

test('a reported handoff carries what was reported; a callback says why the call is due', () => {
  const reported = {...base, status: 'reported', report: 'Helix wants 80 million; I would counter at 70.'};
  assert.match(describeHandoffFor(reported, daniel, now), /already reported back to him\. What was reported: "Helix wants 80 million/);
  assert.match(describeHandoffFor(reported, amara, now), /Daniel Mercer has reported back to the Chairman/);
  const callback = {...base, kind: 'callback', instruction: 'The Chairman wants to discuss Northstar Freight, call him now'};
  assert.match(describeHandoffFor(callback, daniel, now), /asked you \(passed on by Amara Okafor\) to call him\. Reason given: The Chairman wants to discuss Northstar Freight/);
});

test('the prompt block is empty without handoffs and authoritative with them', () => {
  assert.equal(handoffContextText([], daniel, now), '');
  assert.match(handoffContextText([base], daniel, now), /^Instructions from the Chairman that involve you \(authoritative records/);
  assert.match(handoffContextText([base], daniel, now), /never say you know nothing about one of these/);
});

test('the reply confirms exactly what was recorded, from the speaker’s side', () => {
  const cfo = {id: daniel, name: 'Daniel Mercer', title: 'Group CFO'};
  const helix = {id: omar, name: 'Omar Haddad'};
  assert.match(handoffConfirmationNote({kind: 'work', assignee: cfo, counterpart: null, contactId: amara, reportBack: true}),
    /You have passed this to Daniel Mercer \(Group CFO\) and will report back to the Chairman directly\./);
  assert.match(handoffConfirmationNote({kind: 'referral', assignee: cfo, counterpart: helix, contactId: omar, reportBack: true}),
    /The Chairman has referred you to Daniel Mercer \(Group CFO\), who will be in touch with you shortly/);
  assert.match(handoffConfirmationNote({kind: 'work', assignee: cfo, counterpart: null, contactId: daniel, reportBack: true}),
    /This is now yours to handle, and you will report back/);
  assert.match(handoffConfirmationNote({kind: 'work', assignee: cfo, counterpart: null, contactId: daniel, reportBack: true}),
    /Do not claim it is already done/);
});

test('the Chairman’s own group chats reach his phone; his people’s private ones do not', () => {
  const full = {
    events: [],
    worldConversations: [{id: 'mine'}, {id: 'theirs'}],
    worldConversationMessages: [
      {id: 'a', conversation_id: 'mine', sender_contact_id: null},
      {id: 'b', conversation_id: 'mine', sender_contact_id: 'nadia'},
      {id: 'c', conversation_id: 'theirs', sender_contact_id: 'daniel'},
      {id: 'd', conversation_id: 'theirs', sender_contact_id: 'tunde'}
    ]
  };
  const view = chairmanView(full);
  assert.deepEqual(view.worldConversations, [{id: 'mine'}]);
  assert.deepEqual(view.worldConversationMessages.map(m => m.id), ['a', 'b']);
});

test('ages read naturally', () => {
  assert.equal(ageLabel(now - 30e3, now), 'just now');
  assert.equal(ageLabel(now - 60 * 60e3, now), '1 hour ago');
  assert.equal(ageLabel(now - 3 * 86400e3, now), '3 days ago');
});

test('the Chairman’s phone never receives his people’s private lives, but keeps what concerns him', () => {
  const full = {
    events: [{kind: 'colleague-message'}, {kind: 'character-goal-created'}, {kind: 'executive-message-received'}, {kind: 'colleague-call-reported'}, {kind: 'handoff-reported'}],
    worldConversations: [{id: 1}], worldConversationMessages: [{id: 2}], colleagueCalls: [{id: 3}],
    characterMemories: [{id: 4}], characterGoals: [{id: 5}], characterRelationships: [{id: 6}], characterRelationshipEvents: [{id: 7}],
    messages: [{id: 8}], contacts: [{id: 9}]
  };
  const view = chairmanView(full);
  assert.deepEqual(view.events.map(e => e.kind), ['executive-message-received', 'colleague-call-reported', 'handoff-reported']);
  for (const key of ['worldConversations', 'worldConversationMessages', 'colleagueCalls', 'characterMemories', 'characterGoals', 'characterRelationships', 'characterRelationshipEvents'])
    assert.deepEqual(view[key], [], key);
  assert.deepEqual(view.messages, [{id: 8}]);
  assert.equal(chairmanView(null), null);
  assert.equal(chairmanSeesEvent('colleague-call-completed'), false);
  assert.deepEqual(chairmanPushKinds(['colleague-message', 'loan-overdue', 'character-decision']), ['loan-overdue']);
});

// Seen live in Mail and Messages: words written before the in-world rules still said
// "simulated", carried a made-up meeting link, or opened by reciting the date.
test('stored character words are sent to the phone in-world, his own words untouched', () => {
  const full = {
    messages: [
      {id: 'a', direction: 'incoming', body: 'It is a nonbinding, simulated engagement worth USD 66,780.82.'},
      {id: 'b', direction: 'incoming', body: 'Ruth sent the link (https://meet.wata.org/node71-compliance). It is still pending.'},
      {id: 'c', direction: 'incoming', body: 'Today is Thursday 31 December 2026. I have no appointments for you.'},
      {id: 'd', direction: 'outgoing', body: 'Is this a simulation? https://example.com'}
    ],
    worldConversationMessages: [
      {id: 'm1', conversation_id: 'g', sender_contact_id: null, body: 'Thoughts?'},
      {id: 'm2', conversation_id: 'g', sender_contact_id: 'x', body: 'This is only a simulation for now.'}
    ]
  };
  const view = chairmanView(full);
  const body = id => view.messages.find(m => m.id === id).body;
  assert.equal(body('a'), 'It is a nonbinding engagement worth USD 66,780.82.');
  assert.doesNotMatch(body('b'), /https?:|meet\.wata/);
  assert.equal(body('c'), 'I have no appointments for you.');
  assert.equal(body('d'), 'Is this a simulation? https://example.com');
  assert.equal(view.worldConversationMessages.find(m => m.id === 'm2').body, 'This is only a draft for now.');
  assert.equal(view.worldConversationMessages.find(m => m.id === 'm1').body, 'Thoughts?');
  // Nothing stored is changed.
  assert.equal(full.messages[0].body, 'It is a nonbinding, simulated engagement worth USD 66,780.82.');
});

// Seen live in Grace Okafor's reviews: "the system indicates…", "confidence in reliability
// data is 0.2", "scored 58 with 4 pieces of evidence".
test('performance reviews read as HR judgment when shown, other mail untouched', async () => {
  const {reviewTextProblem} = await import('../lib/hr-review-report.mjs');
  assert.equal(reviewTextProblem('Confidence in reliability data is 0.2.'), 'JARGON');
  assert.equal(reviewTextProblem('Reliability scored 58 with 4 pieces of evidence.'), 'JARGON');
  assert.equal(reviewTextProblem('I am confident Daniel will grow into the role.'), null);
  const reviewBody = 'Recommendation: Develop\nDaniel has finished one task so far. No promotion or rank eligibility flags are set, and the system indicates insufficient evidence. I suggest we watch another quarter.\n\nWhat the record shows\n- Reliability: 66/100, improving (8 observations)\n- No evidence for other dimensions; confidence in reliability data is 0.2.';
  const view = chairmanView({
    messages: [
      {id: 'r', direction: 'incoming', subject: 'Performance review · Daniel Mercer', body: reviewBody},
      {id: 'o', direction: 'incoming', subject: 'Cash plan', body: 'Daniel flagged that we need a Q1 forecast.'}
    ],
    documents: [{id: 'd', title: 'Performance review · Daniel Mercer', body: reviewBody}, {id: 'x', title: 'Board pack', body: 'Stage gates and flags.'}]
  });
  const shown = view.messages.find(m => m.id === 'r').body;
  assert.doesNotMatch(shown, /the system|flags|confidence|dimensions/);
  assert.match(shown, /Daniel has finished one task so far\. I suggest we watch another quarter\./);
  assert.match(shown, /Reliability: 66\/100, improving/);
  assert.equal(view.messages.find(m => m.id === 'o').body, 'Daniel flagged that we need a Q1 forecast.');
  assert.doesNotMatch(view.documents.find(d => d.id === 'd').body, /the system/);
  assert.equal(view.documents.find(d => d.id === 'x').body, 'Stage gates and flags.');
});

// Seen live after the first clean-up: "…considered. once sufficient data…" and "The nature eliminates…".
test('cleaned text still reads as whole sentences', async () => {
  const {withoutReviewJargon} = await import('../lib/hr-review-report.mjs');
  const {keepInWorld} = await import('../lib/human-voice.mjs');
  assert.equal(withoutReviewJargon('Watch the remaining dimensions; once data is in, we revisit.'), 'Once data is in, we revisit.');
  assert.equal(keepInWorld('Risk: The simulated nature eliminates exposure.'), 'Risk: The draft status eliminates exposure.');
});
