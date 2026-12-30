// Checks on one spoken line of a colleague call, before it is kept.
//
// Seen in a real call: the recipient greeted herself by name ("Hi Ruth…" from Ruth) and
// copied the caller's words back as her own. A line with either problem is written again
// once, with the problem named. If the rewrite still greets the speaker by their own name
// the try is abandoned (wrong identity); a rewrite that still repeats is kept, since a
// repetitive line is better than a call that never happens. Pure.

import {addressesSelf} from './human-voice.mjs';

/** A speaker greeting themselves has the wrong identity: the only problem that ends a try. */
export const SELF_GREETING = 'you greeted yourself by your own name';

/**
 * Share of words two lines may have in common before one counts as a copy of the other.
 * Near-total: confirming a slot naturally restates its date and time.
 */
export const REPEAT_OVERLAP = 0.95;
/**
 * Distinct words a line needs before it can count as repeating another. A short reply
 * that accepts an offer ("Tuesday 5 January at 09:00 works") naturally reuses its words.
 */
export const REPEAT_MIN_WORDS = 10;

const words = text => String(text || '').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(Boolean);

/** Share of the shorter line's distinct words that also appear in the other line. */
export function overlap(a, b) {
  const x = new Set(words(a)), y = new Set(words(b));
  if (!x.size || !y.size) return 0;
  const [small, large] = x.size <= y.size ? [x, y] : [y, x];
  let shared = 0;
  for (const w of small) if (large.has(w)) shared++;
  return shared / small.size;
}

/**
 * What is wrong with a line, or null when it is fine.
 * @param {string} body          the line
 * @param {string} speakerName   who is saying it
 * @param {string[]} spoken      the lines already said in this call, oldest first
 */
export function callTurnProblem(body, speakerName, spoken = []) {
  if (addressesSelf(body, speakerName)) return SELF_GREETING;
  const long = new Set(words(body)).size >= REPEAT_MIN_WORDS;
  if (long && spoken.some(line => overlap(body, line) >= REPEAT_OVERLAP)) return 'you repeated words already said in this call instead of answering them';
  return null;
}

/** The note added when a line is written again. */
export function retryNote(problem, speakerName, otherName) {
  return ` Your previous attempt was rejected: ${problem}. You are ${speakerName}, speaking to ${otherName}. ` +
    'Answer what they actually said, in your own words, from your side of the conversation.';
}
