// Catches a text reply that says again what the same person last told the Chairman.
//
// Seen live: pressed with "Nobody on my security team has briefed you. Be straight with
// me.", Elena sent back her previous text almost word for word. People who are pushed
// answer the push; they do not paste their last message. A reply that repeats is written
// once more with a note; a rewrite that still repeats is kept (a soft check), since a
// reply is better than none. Only a repeat costs the extra call.

import {overlap} from './call-turn-rules.mjs';
import {runReplyChecks} from './reply-checks.mjs';

/** Share of words a reply may share with the person's own last text before it counts as a repeat. */
export const TEXT_REPEAT_OVERLAP = 0.8;
/** Distinct words both texts need before a repeat can count: short replies reuse words naturally. */
export const TEXT_REPEAT_MIN_WORDS = 10;

const distinctWords = text => new Set(String(text || '').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(Boolean)).size;

/** True when reply mostly restates previous (the same person's last text). Pure. */
export function repeatsLastText(reply, previous) {
  if (!reply || !previous) return false;
  if (distinctWords(reply) < TEXT_REPEAT_MIN_WORDS || distinctWords(previous) < TEXT_REPEAT_MIN_WORDS) return false;
  return overlap(reply, previous) >= TEXT_REPEAT_OVERLAP;
}

/** The note added when the reply is written again. */
export const REPEAT_RETRY_NOTE =
  ' Your previous attempt was rejected: it repeated, nearly word for word, what you last texted him. ' +
  'He has read that already. Answer what he has just said, in new words; if he is challenging something you ' +
  'said, respond to the challenge honestly rather than restating it.';

/**
 * The repeat check, for lib/reply-checks.mjs (soft).
 * @param {string|null} previous the same person's last text to the Chairman
 */
export function repeatCheck(previous) {
  return {name: 'repeat', problem: text => (repeatsLastText(text, previous) ? REPEAT_RETRY_NOTE : null)};
}

/**
 * Generates a reply, once more if it repeats the person's last text.
 * @param {(note:string)=>Promise<string|null>} generate
 * @param {string|null} previous the same person's last text to the Chairman
 */
export function withRepeatCheck(generate, previous) {
  return runReplyChecks(generate, [repeatCheck(previous)]);
}
