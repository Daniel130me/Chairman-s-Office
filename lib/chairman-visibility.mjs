// What the Chairman can see of his people's lives. A real chairman does not read his
// executives' calls and texts with each other, their private goals or what they
// privately remember; he learns what they choose to tell him, or what goes wrong.
//
// All of it is still stored (for continuity, export and training); this only decides
// what is sent to his phone and what notifies him. Pure, so it is unit-tested directly.

import {cleanStoredCharacterText} from './human-voice.mjs';
import {REVIEW_TITLE, withoutReviewJargon} from './hr-review-report.mjs';

/** Event kinds that describe characters' private activity among themselves. */
export const PRIVATE_EVENT_KINDS = Object.freeze(new Set([
  'colleague-message',
  'colleague-call-requested',
  'colleague-call-completed',
  'colleague-call-declined',
  'colleague-call-missed',
  'colleague-call-failed',
  'character-goal-created',
  'character-goal-progress',
  'character-goal-completed',
  'character-initiative-opened',
  'character-decision'
]));

/** True when the Chairman may see or be notified about an event of this kind. */
export function chairmanSeesEvent(kind) {
  return !PRIVATE_EVENT_KINDS.has(kind);
}

/** Push notification kinds, without the private ones. */
export function chairmanPushKinds(kinds) {
  return kinds.filter(chairmanSeesEvent);
}

/**
 * Group chats the Chairman is in: those with at least one message he wrote. His own
 * messages are stored with no sender contact (null); conversations his people hold
 * among themselves only ever have a contact as sender.
 * Non-standard note (flagged): membership is read from his messages, not a column,
 * so a group whose only messages by him fell outside the loaded window (the latest
 * 500 messages) would not show until he writes in it again.
 */
export function chairmanConversationIds(messages) {
  return new Set((messages || [])
    .filter(message => message.sender_contact_id === null && message.conversation_id)
    .map(message => message.conversation_id));
}

/** Messages his people sent him: direction 'incoming' (his own are 'outgoing'). */
const FROM_CHARACTER_DIRECTION = 'incoming';

/** A message row with its character-written text kept in the world (see cleanStoredCharacterText). */
function cleanedMessage(message) {
  const review = REVIEW_TITLE.test(message.subject || '');
  return {
    ...message,
    body: cleanStoredCharacterText(review ? withoutReviewJargon(message.body) : message.body),
    ...(typeof message.subject === 'string' ? { subject: cleanStoredCharacterText(message.subject) } : {})
  };
}

/**
 * The phone's view of the world state: private conversations, calls between
 * characters, their memories, goals and private views of each other are left out.
 * Group chats he started or wrote in stay, with their messages, since he is in them.
 */
export function chairmanView(state) {
  if (!state) return state;
  const own = chairmanConversationIds(state.worldConversationMessages);
  return {
    ...state,
    events: (state.events || []).filter(event => chairmanSeesEvent(event.kind)),
    worldConversations: (state.worldConversations || []).filter(conversation => own.has(conversation.id)),
    // Words his people wrote are cleaned as they are sent; his own words are left exactly as typed.
    documents: (state.documents || []).map(document => (REVIEW_TITLE.test(document.title || '') ? { ...document, body: withoutReviewJargon(document.body) } : document)),
    messages: (state.messages || []).map(message => (message.direction === FROM_CHARACTER_DIRECTION ? cleanedMessage(message) : message)),
    worldConversationMessages: (state.worldConversationMessages || [])
      .filter(message => own.has(message.conversation_id))
      .map(message => (message.sender_contact_id ? cleanedMessage(message) : message)),
    colleagueCalls: [],
    characterMemories: [],
    characterGoals: [],
    characterRelationships: [],
    characterRelationshipEvents: []
  };
}
