// Checks on one spoken line of a colleague call, before it is kept.
//
// Seen in a real call: the recipient greeted herself by name ("Hi Ruth…" from Ruth) and
// copied the caller's words back as her own. A line with either problem is written again
// once, with the problem named. If the rewrite still greets the speaker by their own name
// the try is abandoned (wrong identity); a rewrite that still repeats is kept, since a
// repetitive line is better than a call that never happens. Pure.

import {addressesSelf} from './human-voice.mjs';

/** A speaker greeting themselves has the wrong identity: a rewrite that still does ends the try. */
export const SELF_GREETING = 'you greeted yourself by your own name';
/** Wrong dates are wrong facts: a rewrite that still has one ends the try too. */
export const PAST_DATE = 'you named a date that has already passed';
export const WRONG_WEEKDAY = 'you gave a weekday that does not match its date';
/** Problems a second attempt may not keep. */
export const HARD_PROBLEMS = Object.freeze([SELF_GREETING, PAST_DATE, WRONG_WEEKDAY]);

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const MONTH = '(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\.?';
const WEEKDAY = '(?:(mon|tue|wed|thu|fri|sat|sun)[a-z]*\\.?,?\\s+)?';
// "Tuesday, 5 January 2027", "5 Jan 2027", "Tuesday January 5, 2027", "Jan 5 2027".
const DAY_FIRST = new RegExp(WEEKDAY + '(\\d{1,2})(?:st|nd|rd|th)?\\s+' + MONTH + ',?\\s+(\\d{4})', 'gi');
const MONTH_FIRST = new RegExp(WEEKDAY + MONTH + '\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(\\d{4})', 'gi');

/** Explicit dates with a year in a line, with any weekday named next to them. */
export function explicitDates(text) {
  const found = [];
  const add = (weekday, day, month, year) => {
    const m = MONTHS.indexOf(month.toLowerCase().slice(0, 3)), d = Number(day), y = Number(year);
    const date = new Date(Date.UTC(y, m, d));
    if (m < 0 || date.getUTCDate() !== d) return; // not a real date ("31 Feb")
    found.push({date, weekday: weekday ? WEEKDAYS.indexOf(weekday.toLowerCase().slice(0, 3)) : null});
  };
  for (const x of String(text || '').matchAll(DAY_FIRST)) add(x[1], x[2], x[3], x[4]);
  for (const x of String(text || '').matchAll(MONTH_FIRST)) add(x[1], x[3], x[2], x[4]);
  return found;
}

/** A past date or a weekday that does not fit its date, or null. today: a Date. */
export function dateProblem(text, today = new Date()) {
  const start = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  for (const {date, weekday} of explicitDates(text)) {
    if (date.getTime() < start) return PAST_DATE;
    if (weekday !== null && weekday !== date.getUTCDay()) return WRONG_WEEKDAY;
  }
  return null;
}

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
export function callTurnProblem(body, speakerName, spoken = [], today = new Date()) {
  if (addressesSelf(body, speakerName)) return SELF_GREETING;
  const date = dateProblem(body, today);
  if (date) return date;
  const long = new Set(words(body)).size >= REPEAT_MIN_WORDS;
  if (long && spoken.some(line => overlap(body, line) >= REPEAT_OVERLAP)) return 'you repeated words already said in this call instead of answering them';
  return null;
}

/** The note added when a line is written again. */
export function retryNote(problem, speakerName, otherName) {
  return ` Your previous attempt was rejected: ${problem}. You are ${speakerName}, speaking to ${otherName}. ` +
    'Answer what they actually said, in your own words, from your side of the conversation.';
}
