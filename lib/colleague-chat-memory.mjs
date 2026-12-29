// What two executives remember from one message in their group chat.
//
// The call that writes a chat message also returns, in the same answer, one sentence
// worth remembering (or nothing). It is saved straight to both people's memories, so a
// chat message no longer needs two further AI calls to extract memories from it.
// The speaker said it (confirmed); the recipient heard it (reported).
import {secretPattern} from './character-intelligence.mjs';

export const CHAT_MEMORY_MIN = 12, CHAT_MEMORY_MAX = 300;
export const CHAT_MEMORY_DEFAULT_IMPORTANCE = 2;
const SPEAKER_CONFIDENCE = 0.9, RECIPIENT_CONFIDENCE = 0.7;

/** The memory sentence from the model's answer, or null when there is nothing durable. Pure. */
export function parseChatMemory(raw) {
  const content = typeof raw?.memory === 'string' ? raw.memory.trim().replace(/\s+/g, ' ').slice(0, CHAT_MEMORY_MAX) : '';
  if (content.length < CHAT_MEMORY_MIN || secretPattern.test(content)) return null;
  const n = Number(raw.memoryImportance);
  const importance = Number.isInteger(n) && n >= 1 && n <= 5 ? n : CHAT_MEMORY_DEFAULT_IMPORTANCE;
  return {content, importance, commitment: raw.memoryIsCommitment === true};
}

/** The two memory rows for one chat message. Pure. */
export function chatMemoryRows({messageId, speakerId, recipientId, memory}) {
  const memoryType = memory.commitment ? 'commitment' : 'interaction';
  const row = (contactId, epistemicStatus, confidence) => ({
    contactId, memoryType, epistemicStatus, sensitivity: 'internal', content: memory.content,
    confidence, importance: memory.importance, operationKey: 'chat-memory:' + messageId + ':' + contactId
  });
  return [row(speakerId, 'confirmed', SPEAKER_CONFIDENCE), row(recipientId, 'reported', RECIPIENT_CONFIDENCE)];
}

/** Instruction appended to the chat prompt so the same answer carries the memory. */
export const CHAT_MEMORY_RULES = 'Also return "memory": one sentence in the third person naming both people, stating only what is durable from your message (a fact shared, a commitment, a disagreement), or "" if nothing is worth remembering; "memoryImportance": 1-5; "memoryIsCommitment": true only if someone promised to do something.';
