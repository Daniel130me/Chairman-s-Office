// What the Chairman can see of his people's lives. A real chairman does not read his
// executives' calls and texts with each other, their private goals or what they
// privately remember; he learns what they choose to tell him, or what goes wrong.
//
// All of it is still stored (for continuity, export and training); this only decides
// what is sent to his phone and what notifies him. Pure, so it is unit-tested directly.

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
 * The phone's view of the world state: private conversations, calls between
 * characters, their memories, goals and private views of each other are left out.
 */
export function chairmanView(state) {
  if (!state) return state;
  return {
    ...state,
    events: (state.events || []).filter(event => chairmanSeesEvent(event.kind)),
    worldConversations: [],
    worldConversationMessages: [],
    colleagueCalls: [],
    characterMemories: [],
    characterGoals: [],
    characterRelationships: [],
    characterRelationshipEvents: []
  };
}
