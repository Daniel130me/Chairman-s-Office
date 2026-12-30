import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const world = readFileSync('backend/src/world.mjs', 'utf8');
const conversation = readFileSync('frontend/src/apps/messages/Conversation.jsx', 'utf8');

test('booked meetings in a briefing carry the guests by name', () => {
  assert.match(world, /array_agg\(c\.name ORDER BY c\.name\)/);
  // Guests now travel inside the meeting record (lib/meeting-briefing.mjs).
  assert.match(world, /meetingBriefingEntry\(m,world\.timezone\)/);
});

test('the briefing size log names sizes and positions only, never content', () => {
  const log = world.slice(world.indexOf("console.info('[Briefing]"), world.indexOf('\n', world.indexOf("console.info('[Briefing]")));
  assert.match(log, /largest/);
  assert.doesNotMatch(log, /focus|body|historyText/);
});

test('typing in a chat does not rebuild or redraw the history', () => {
  assert.match(conversation, /const messages = useMemo\(/);
  assert.match(conversation, /\[state\.messages, contact\.id\]/);
  assert.match(conversation, /const MessageList = memo\(/);
  assert.match(conversation, /<MessageList messages=\{messages\} \/>/);
});
