import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {parseChatMemory, chatMemoryRows, CHAT_MEMORY_DEFAULT_IMPORTANCE} from '../lib/colleague-chat-memory.mjs';

test('a durable memory sentence is kept, tidied and scored', () => {
  assert.deepEqual(parseChatMemory({memory: '  Daniel told Amara the Helix review\n will be ready Friday. ', memoryImportance: 4, memoryIsCommitment: true}),
    {content: 'Daniel told Amara the Helix review will be ready Friday.', importance: 4, commitment: true});
});

test('nothing durable, too short, a secret or junk means no memory', () => {
  assert.equal(parseChatMemory({memory: ''}), null);
  assert.equal(parseChatMemory({memory: 'ok'}), null);
  assert.equal(parseChatMemory({}), null);
  assert.equal(parseChatMemory(null), null);
  assert.equal(parseChatMemory({memory: 42}), null);
  assert.equal(parseChatMemory({memory: 'Daniel shared the key gsk_' + 'a'.repeat(30) + ' with Amara'}), null);
});

test('a missing or out-of-range importance falls back to the default', () => {
  assert.equal(parseChatMemory({memory: 'Daniel told Amara payroll is done.', memoryImportance: 9}).importance, CHAT_MEMORY_DEFAULT_IMPORTANCE);
  assert.equal(parseChatMemory({memory: 'Daniel told Amara payroll is done.', memoryImportance: '3'}).importance, 3);
  assert.equal(parseChatMemory({memory: 'Daniel told Amara payroll is done.'}).commitment, false);
});

test('the speaker remembers it as confirmed, the recipient as reported, each once', () => {
  const rows = chatMemoryRows({messageId: 'm1', speakerId: 's', recipientId: 'r', memory: {content: 'Daniel told Amara X.', importance: 3, commitment: false}});
  assert.equal(rows.length, 2);
  assert.deepEqual(rows.map(r => [r.contactId, r.epistemicStatus, r.memoryType]), [['s', 'confirmed', 'interaction'], ['r', 'reported', 'interaction']]);
  assert.deepEqual(rows.map(r => r.operationKey), ['chat-memory:m1:s', 'chat-memory:m1:r']);
  assert.equal(chatMemoryRows({messageId: 'm', speakerId: 's', recipientId: 'r', memory: {content: 'x', importance: 1, commitment: true}})[0].memoryType, 'commitment');
});

test('autonomous chat messages save memory directly and see their relationship to the recipient', () => {
  const src = readFileSync('lib/autonomous-communications.mjs', 'utf8');
  const auto = src.slice(src.indexOf('export async function processAutonomousCommunications'), src.indexOf('export async function sendWorldMessage'));
  assert.doesNotMatch(auto, /enqueueCharacterMemory/);
  assert.match(auto, /parseChatMemory\(raw\)/);
  assert.match(auto, /CHAT_MEMORY_RULES/);
  assert.match(auto, /speakerIntelligence\.relationships\|\|\[\]\)\.filter\(r=>r\.contact_id===recipient\.id\)/);
  assert.match(auto, /realWorldDecisionContext\(userId,CHAT_NEWS_LIMIT\)/);
});
