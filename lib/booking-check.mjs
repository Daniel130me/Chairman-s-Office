// Catches a reply that treats a call or meeting with the Chairman as booked when nothing is.
//
// Seen live: Dr. Kovács held the Chairman to "the 5 January alignment call" and then said
// "Our call is set for Tuesday 5 January at 10 am CET", though nothing was ever booked; her
// own earlier text had spoken of it. The briefing already lists what is really on his
// calendar; models still follow the conversation. A reply that claims a booking when the
// briefing shows none is written once more with the problem named. A rewrite that still
// claims one is kept (a soft check, like lib/promise-check.mjs), since a reply is better
// than none. Pure helpers, so tested.

const MEETING_NOUN = String.raw`(?:call|meeting|catch-up|sync|session|check-in)`;
const BOOKED_WORD = String.raw`(?:set|scheduled|booked|confirmed|locked in|fixed|arranged|in the diary|on the calendar)`;

const BOOKING_CLAIMS = [
  // "Our call is set for Tuesday", "the meeting has been confirmed"
  new RegExp(String.raw`\b(?:our|the|your|this|that)\s+(?:[a-z-]+\s+)?${MEETING_NOUN}\b[^.?!]{0,60}?\b(?:is|was|['’]s|has been|remains)\s+(?:(?:still|now|already|all)\s+)?${BOOKED_WORD}\b`, 'i'),
  // "I've booked our call", "we have scheduled the meeting"
  new RegExp(String.raw`\b(?:I|we)(?:['’]ve| have)\s+(?:already\s+)?(?:set|scheduled|booked|confirmed|locked in)\s+(?:our|the|a|your)\s+(?:[a-z-]+\s+)?${MEETING_NOUN}\b`, 'i'),
  // "the 5 January alignment call", "our Tuesday meeting": a dated call spoken of as existing
  new RegExp(String.raw`\b(?:our|the)\s+(?:\d{1,2}(?:st|nd|rd|th)?\s+[a-z]+|[a-z]+day)\s+(?:[a-z-]+\s+)?${MEETING_NOUN}\b`, 'i')
];

/** True when a reply speaks of a call or meeting with the Chairman as already booked. */
export function claimsBooking(text) {
  return BOOKING_CLAIMS.some(pattern => pattern.test(String(text || '')));
}

/** The note added when the reply is written again. */
export const BOOKING_RETRY_NOTE =
  ' Your previous attempt was rejected: it spoke of a call or meeting with the Chairman as booked, but nothing ' +
  'with you is on his calendar. If one was discussed, say plainly that no time was ever fixed and offer one or ask ' +
  'what suits him. Never say a call or meeting with him is set, scheduled or confirmed.';

/**
 * Generates a reply, once more if it claims a booking that does not exist. enabled=false
 * (something with this person really is on his calendar) skips the check.
 * @param {(note:string)=>Promise<string|null>} generate
 */
export async function withBookingCheck(generate, {enabled = true} = {}) {
  const first = await generate('');
  if (!enabled || !first || !claimsBooking(first)) return first;
  console.warn('[Reply] rewritten: claimed a booking that does not exist');
  const second = await generate(BOOKING_RETRY_NOTE);
  if (second && claimsBooking(second)) console.warn('[Reply] kept despite a booking claim');
  return second || first;
}
