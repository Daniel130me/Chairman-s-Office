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
