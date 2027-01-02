// Catches wrong dates in what characters say, before it reaches the Chairman.
//
// Seen in real messages: "Tuesday 12 Dec" and "Thursday 14 Dec" offered as meeting slots
// on 31 December (both past, and 12 December 2026 was a Saturday). Two checks:
//   - a weekday that does not match its date: always wrong, year given or not;
//   - a past date offered for something to happen (a slot, a meeting, a call): wrong.
//     Mentioning a past event ("November payroll was paid on 28 Nov") is fine.
// A year-less date is read as the occurrence nearest today. Pure, so tested.

import {runReplyChecks} from './reply-checks.mjs';

export const PAST_DATE = 'you named a date that has already passed';
export const WRONG_WEEKDAY = 'you gave a weekday that does not match its date';
export const HOLIDAY_SLOT = 'you offered a meeting or call on a public holiday, when offices are closed';

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const MONTH = '(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\.?';
const WEEKDAY = '(?:\\b(mon(?:day)?|tue(?:s|sday)?|wed(?:nesday)?|thu(?:rs|rsday)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?)\\b\\.?,?\\s+)?';
const YEAR = '(?:,?\\s+(\\d{4}))?';
// "Tuesday, 5 January 2027", "5 Jan", "Tuesday January 5, 2027", "Jan 5".
const DAY_FIRST = new RegExp(WEEKDAY + '\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+' + MONTH + '\\b' + YEAR, 'gi');
const MONTH_FIRST = new RegExp(WEEKDAY + '\\b' + MONTH + '\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b' + YEAR, 'gi');
/** Words that make a date something meant to happen, not something that happened. */
const SCHEDULING = /\b(slot|slots|meet|meeting|call|available|availability|free|book|booked|schedule|scheduled|lock|confirm|confirmed|works for|suit|suits|invite|join)\b/i;

const utcDay = (y, m, d) => {
  const date = new Date(Date.UTC(y, m, d));
  return date.getUTCMonth() === m && date.getUTCDate() === d ? date : null; // drops "31 Feb"
};

/** Dates in a line: the date (its nearest occurrence when no year is given) and the weekday named. */
export function datesIn(text, today = new Date()) {
  const found = [];
  const thisYear = today.getUTCFullYear();
  let match = '';
  const add = (weekday, day, month, year) => {
    const m = MONTHS.indexOf(month.toLowerCase().slice(0, 3)), d = Number(day);
    if (m < 0) return;
    const years = year ? [Number(year)] : [thisYear - 1, thisYear, thisYear + 1];
    const options = years.map(y => utcDay(y, m, d)).filter(Boolean);
    if (!options.length) return;
    const date = options.reduce((a, b) => Math.abs(b - today) < Math.abs(a - today) ? b : a);
    found.push({date, weekday: weekday ? WEEKDAYS.indexOf(weekday.toLowerCase().slice(0, 3)) : null, weekdayWord: weekday || null, hasYear: !!year, phrase: match});
  };
  for (const x of String(text || '').matchAll(DAY_FIRST)) { match = x[0].trim(); add(x[1], x[2], x[3], x[4]); }
  for (const x of String(text || '').matchAll(MONTH_FIRST)) { match = x[0].trim(); add(x[1], x[3], x[2], x[4]); }
  return found;
}

/**
 * What is wrong with the dates in a text, or null.
 * @param {string} text
 * @param {Date} today  the present moment
 */
export function dateProblem(text, today = new Date()) {
  return dateIssue(text, today)?.problem || null;
}

/** The problem and the date phrase that caused it (a date only, safe to log), or null. */
export function dateIssue(text, today = new Date()) {
  const start = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  for (const sentence of String(text || '').split(/(?<=[.!?])\s+|\n+/)) {
    for (const {date, weekday, phrase} of datesIn(sentence, today)) {
      // A weekday must fit the date; a year-less date means its nearest occurrence.
      if (weekday !== null && date.getUTCDay() !== weekday) return {problem: WRONG_WEEKDAY, phrase};
      if (date.getTime() < start && SCHEDULING.test(sentence)) return {problem: PAST_DATE, phrase};
    }
  }
  return null;
}

/** Days of calendar a character sees ahead, so weekdays are read, not worked out. */
export const CALENDAR_DAYS = 14;

/**
 * The coming days with their weekdays, in the world's timezone: "Thu 31 Dec 2026, Fri 1 Jan 2027, …".
 * Models get weekdays wrong when they work them out; with this they look them up. Pure.
 */
export function calendarAhead(today = new Date(), timezone = 'UTC', days = CALENDAR_DAYS, notesFor = null) {
  const format = new Intl.DateTimeFormat('en-GB', {timeZone: timezone, weekday: 'short', day: 'numeric', month: 'short', year: 'numeric'});
  const localDay = new Intl.DateTimeFormat('en-CA', {timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit'});
  return Array.from({length: days}, (_, i) => {
    const date = new Date(today.getTime() + i * 86400000);
    // Important dates in brackets: "Fri 1 Jan 2027 (New Year's Day, public holiday; payroll day)".
    const notes = notesFor ? notesFor(localDay.format(date)) : [];
    return format.format(date).replace(/,/g, '') + (notes.length ? ' (' + notes.join('; ') + ')' : '');
  }).join(', ');
}


/** Furthest a stated date may be moved to fit its weekday: "Tuesday 2 Jan" means Tuesday the 5th. */
export const WEEKDAY_FIX_DAYS = 3;
const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * Fixes a weekday that does not fit its date the way a reader would: by moving the date to
 * the nearest matching weekday, at most WEEKDAY_FIX_DAYS away and not in the past. Returns
 * the corrected text, or null when any mismatch has no single clear fix. NON-STANDARD:
 * corrects model output rather than asking again, because models repeat the same slip.
 */
export function fixWeekdays(text, today = new Date()) {
  const start = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  let out = String(text || '');
  for (const {date, weekday, weekdayWord, hasYear, phrase} of datesIn(out, today)) {
    if (weekday === null || date.getUTCDay() === weekday) continue;
    const fits = [];
    for (let shift = -WEEKDAY_FIX_DAYS; shift <= WEEKDAY_FIX_DAYS; shift++) {
      const candidate = new Date(date.getTime() + shift * 86400000);
      if (candidate.getUTCDay() === weekday && candidate.getTime() >= start) fits.push(candidate);
    }
    if (fits.length !== 1) return null;
    const fixed = fits[0];
    const replacement = weekdayWord + ' ' + fixed.getUTCDate() + ' ' + MONTH_NAMES[fixed.getUTCMonth()] + (hasYear ? ' ' + fixed.getUTCFullYear() : '');
    out = out.replace(phrase, replacement);
  }
  return out;
}

/**
 * A meeting or call offered on a public holiday, or null. Soft: people avoid it, but an
 * urgent matter can still be set for one. isHoliday: ('YYYY-MM-DD') => boolean.
 */
export function holidayProblem(text, today = new Date(), isHoliday = () => false) {
  for (const sentence of String(text || '').split(/(?<=[.!?])\s+|\n+/)) {
    if (!SCHEDULING.test(sentence)) continue;
    for (const {date} of datesIn(sentence, today)) if (isHoliday(date.toISOString().slice(0, 10))) return HOLIDAY_SLOT;
  }
  return null;
}

/** The note added when a text is written again because of a date. */
export function dateRetryNote(problem, now) {
  return ` Your previous attempt was rejected: ${problem}. The present date and time is ${now}. ` +
    'Any date you offer, accept or confirm must be after it, and its weekday must be correct.';
}

/**
 * The date checks, for lib/reply-checks.mjs. A weekday slip with one clear fix is corrected
 * in place; any other wrong date is hard (the reply is withheld if the rewrite is still
 * wrong); a slot on a public holiday is soft (kept if it stays: it may be urgent).
 * @param {{now?:string, today?:Date, isHoliday?:(day:string)=>boolean}} [options]
 */
export function dateChecks({now, today = new Date(), isHoliday} = {}) {
  const moment = now || today.toISOString();
  const checks = [{
    name: 'date',
    hard: true,
    problem: text => {
      const problem = dateProblem(text, today);
      return problem ? dateRetryNote(problem, moment) : null;
    },
    repair: text => {
      if (dateProblem(text, today) !== WRONG_WEEKDAY) return null;
      const fixed = fixWeekdays(text, today);
      return fixed && !dateProblem(fixed, today) ? fixed : null;
    }
  }];
  if (isHoliday) checks.push({
    name: 'holiday',
    problem: text => {
      const holiday = holidayProblem(text, today, isHoliday);
      return holiday ? dateRetryNote(holiday, moment) : null;
    }
  });
  return checks;
}

/**
 * Generates a text, and once more with the problem named if its dates are wrong.
 * Returns null when the second attempt is still wrong: no message beats a wrong date.
 * @param {(note:string)=>Promise<any>} generate  called with '' first, then with the retry note
 */
export function withDateCheck(generate, {now, today = new Date(), textOf, withText, isHoliday} = {}) {
  return runReplyChecks(generate, dateChecks({now, today, isHoliday}), {textOf, withText});
}
