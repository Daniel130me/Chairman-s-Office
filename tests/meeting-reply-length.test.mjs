import test from 'node:test';
import assert from 'node:assert/strict';
import {keepSpokenSentences, parseMeetingReply, buildMeetingPrompt, MAX_SPOKEN_SENTENCES} from '../lib/meeting-rules.mjs';

// Found live: boardroom replies ran to four or five sentences though the prompt asked for two or three.
test('a spoken reply keeps its first three whole sentences', () => {
  const reply = 'I agree the payroll run is critical.\n\nWe have $421.8 million in cash. However, costs could rise 2 % this quarter. I will send the model tomorrow.';
  assert.equal(keepSpokenSentences(reply), 'I agree the payroll run is critical.\n\nWe have $421.8 million in cash. However, costs could rise 2 % this quarter.');
});

test('short replies, decimals, titles and initials are left alone', () => {
  assert.equal(keepSpokenSentences('Short. Two.'), 'Short. Two.');
  assert.equal(keepSpokenSentences('Cash is $421.8 million. Payroll is fine. Costs rise 1.5 %.'), 'Cash is $421.8 million. Payroll is fine. Costs rise 1.5 %.');
  assert.equal(keepSpokenSentences('Dr. Kovács agrees. We should wait. U.S. rules differ. Fourth one.'), 'Dr. Kovács agrees. We should wait. U.S. rules differ.');
  assert.equal(keepSpokenSentences('Is it ready? Yes! "We go." Then more.'), 'Is it ready? Yes! "We go."');
});

test('the saved meeting turn is trimmed and the prompt asks for three at most', () => {
  assert.equal(parseMeetingReply('One. Two. Three. Four. Five.').message, 'One. Two. Three.');
  assert.equal(parseMeetingReply('[INTERJECT] Hold on.', {allowInterjection: true}).deliveryStyle, 'interjection');
  const prompt = buildMeetingPrompt({meetingTitle: 't', empireName: 'e', person: {id: 'a', name: 'A', title: 'CFO', temperament: 'calm', agenda: 'cash'}, attendees: [], history: []});
  assert.match(prompt, new RegExp('within ' + MAX_SPOKEN_SENTENCES + ' short sentences at most'));
});

// Seen live: the second speaker restated the first speaker's figures and conclusion.
test('a later speaker in the round is told who already answered and to add a new angle', async () => {
  const {earlierThisRoundRule} = await import('../lib/meeting-rules.mjs');
  assert.equal(earlierThisRoundRule([]), '');
  const rule = earlierThisRoundRule([{speaker: 'Daniel Mercer'}, {speaker: 'Daniel Mercer'}, {speaker: 'Nadia Mensah'}]);
  assert.match(rule, /^Daniel Mercer and Nadia Mensah already answered this\./);
  assert.match(rule, /Do not restate their figures, reasons or next step/);
  const base = {meetingTitle: 't', empireName: 'e', person: {id: 'a', name: 'A', title: 'CoS', temperament: 'c', agenda: 'x'}, attendees: [], history: []};
  assert.doesNotMatch(buildMeetingPrompt(base), /already answered/);
  assert.match(buildMeetingPrompt({...base, earlierThisRound: [{speaker: 'Daniel Mercer'}]}), /Daniel Mercer already answered this/);
});
