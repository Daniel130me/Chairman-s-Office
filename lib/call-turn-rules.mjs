// Checks on one spoken line of a colleague call, before it is kept.
//
// Seen in a real call: the recipient greeted herself by name ("Hi Ruth…" from Ruth) and
// copied the caller's words back as her own. A line with either problem is written again
// once, with the problem named. If the rewrite still greets the speaker by their own name
// the try is abandoned (wrong identity); a rewrite that still repeats is kept, since a
// repetitive line is better than a call that never happens. Pure.

import {addressesSelf} from './human-voice.mjs';
import {PAST_DATE, WRONG_WEEKDAY, dateProblem, holidayProblem} from './date-check.mjs';

/** A speaker greeting themselves has the wrong identity: a rewrite that still does ends the try. */
export const SELF_GREETING = 'you greeted yourself by your own name';
/** Wrong dates are wrong facts (lib/date-check.mjs): a rewrite that still has one ends the try too. */
export {PAST_DATE, WRONG_WEEKDAY, dateProblem};
/** Problems a second attempt may not keep. */
export const HARD_PROBLEMS = Object.freeze([SELF_GREETING, PAST_DATE, WRONG_WEEKDAY]);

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
 * @param {Date} today           the present day, for dates that have already passed
 */
/** True when a line opens by calling the speaker by their own name: "Ruth, could you…" from Ruth. */
export function opensWithOwnName(body, speakerName) {
  const names = String(speakerName || '').replace(/^(dr|mr|mrs|ms|prof)\.?\s+/i, '').trim();
  if (!names) return false;
  const first = names.split(/\s+/)[0];
  const escape = v => v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp('^\\s*(?:' + escape(names) + '|' + escape(first) + ')\\s*[,!:–-]', 'i').test(String(body || ''));
}

export function callTurnProblem(body, speakerName, spoken = [], today = new Date(), isHoliday = () => false) {
  if (addressesSelf(body, speakerName) || opensWithOwnName(body, speakerName)) return SELF_GREETING;
  const date = dateProblem(body, today);
  if (date) return date;
  // Soft: rewritten once, kept if it stays (lib/date-check.mjs).
  const holiday = holidayProblem(body, today, isHoliday);
  if (holiday) return holiday;
  const long = new Set(words(body)).size >= REPEAT_MIN_WORDS;
  if (long && spoken.some(line => overlap(body, line) >= REPEAT_OVERLAP)) return 'you repeated words already said in this call instead of answering them';
  return null;
}

/** The note added when a line is written again. */
export function retryNote(problem, speakerName, otherName) {
  return ` Your previous attempt was rejected: ${problem}. You are ${speakerName}, speaking to ${otherName}. ` +
    'Answer what they actually said, in your own words, from your side of the conversation.';
}
