// Calls that two characters agree between themselves.
//
// Characters could only call each other "now". When two of them agreed a call for a set
// time ("Confirmed, 15:00 WAT today works"), nothing held it at 15:00, so the goal behind
// it never closed: they kept re-confirming the same call every day, burning AI quota, and
// one of them even apologised to the Chairman for "missing our 15:00 call".
//
// agreedCallTime reads one agreed time from a message. The agency code books a colleague
// call at that time, once per conversation, and stops the back-and-forth while it waits.
// Pure, so tested.

import {datesIn} from './date-check.mjs';

/** Words that mean the time is agreed, not just proposed. */
const AGREEMENT = /\b(?:confirm(?:ed|ing)?|works for me|that works|lock(?:ed)? (?:it )?in|agreed|see you|(?:speak|talk) (?:to you )?then|booked|set for|scheduled for)\b/i;
/** "15:00 works", "3pm works". */
const TIME_WORKS = /\d(?::\d{2})?\s*(?:am|pm)?\s*(?:WAT|GMT|UTC)?\s+works\b/i;

/** A clock time: "15:00", "9:30 am", "3pm". A bare number ("12%", "2027") is not a time. */
const TIME = /\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\b(?:\s*(WAT|GMT|UTC))?/gi;

/** Zones characters name, as hours ahead of UTC. Any other time is read in the world's zone. */
const ZONE_OFFSETS = {WAT: 1, GMT: 0, UTC: 0};

/** How far ahead an agreed call may be booked, and how late one may still start. */
export const AGREED_CALL_MAX_DAYS = 14, AGREED_CALL_GRACE_MINUTES = 10;

const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

/** Hours ahead of UTC that a time zone is at a given instant. */
function zoneOffsetHours(timezone, at) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {timeZone: timezone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric'})
    .formatToParts(at).map(p => [p.type, p.value]));
  const local = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute);
  return Math.round((local - at.getTime()) / 36e5 * 4) / 4;
}

/** The world's local calendar day at an instant, as a UTC-midnight Date (what datesIn expects). */
function localDay(now, timezone) {
  const [y, m, d] = new Intl.DateTimeFormat('en-CA', {timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit'}).format(now).split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

/** Every distinct clock time in a message, as {hour, minute, zone}. */
function clockTimes(text) {
  const times = [];
  for (const m of text.matchAll(TIME)) {
    if (!m[2] && !m[3]) continue;                     // needs minutes or am/pm to be a time
    let hour = Number(m[1]);
    const minute = Number(m[2] || 0), meridiem = (m[3] || '').toLowerCase();
    if (meridiem === 'pm' && hour < 12) hour += 12;
    if (meridiem === 'am' && hour === 12) hour = 0;
    if (hour > 23 || minute > 59) continue;
    // The sentence the time sits in, to tell a question from an agreement.
    const start = Math.max(text.lastIndexOf('.', m.index), text.lastIndexOf('!', m.index), text.lastIndexOf('?', m.index - 1), text.lastIndexOf('\n', m.index)) + 1;
    const ends = ['.', '!', '?', '\n'].map(c => text.indexOf(c, m.index + m[0].length)).filter(i => i >= 0);
    const sentence = text.slice(start, ends.length ? Math.min(...ends) + 1 : text.length);
    if (!times.some(t => t.hour === hour && t.minute === minute)) times.push({hour, minute, zone: m[4] ? m[4].toUpperCase() : null, sentence});
  }
  return times;
}

/** The day a message agrees on: an explicit date, "tomorrow", a weekday, or today. Null when unclear. */
function agreedDay(text, today) {
  const dates = datesIn(text, today);
  if (dates.length > 1) return null;
  if (dates.length === 1) return dates[0].date;
  if (/\btomorrow\b/i.test(text)) return new Date(today.getTime() + 864e5);
  const named = WEEKDAYS.filter(w => new RegExp('\\b' + w + '\\b', 'i').test(text));
  if (named.length > 1) return null;
  if (named.length === 1) {
    const ahead = (WEEKDAYS.indexOf(named[0]) - today.getUTCDay() + 7) % 7;
    return new Date(today.getTime() + ahead * 864e5);
  }
  return today;
}

/**
 * The instant a message agrees a call for, or null when it agrees nothing clear: no
 * agreement wording, no time, or a choice of times ("10:00 or 14:00") still to be made.
 * Times already past, or more than AGREED_CALL_MAX_DAYS away, are not booked.
 */
export function agreedCallTime(body, {now = new Date(), timezone = 'UTC'} = {}) {
  const text = String(body || '');
  if (!(AGREEMENT.test(text) || TIME_WORKS.test(text)) || /^\s*just a proposal/i.test(text)) return null;
  const times = clockTimes(text);
  if (times.length !== 1) return null;
  // "Can you confirm 15:00?" asks; it does not agree.
  if (times[0].sentence.trim().endsWith('?')) return null;
  const day = agreedDay(text, localDay(now, timezone));
  if (!day) return null;
  const {hour, minute, zone} = times[0];
  const wall = Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate(), hour, minute);
  const offset = zone ? ZONE_OFFSETS[zone] : zoneOffsetHours(timezone, new Date(wall));
  const at = new Date(wall - offset * 36e5);
  if (at.getTime() < now.getTime() - AGREED_CALL_GRACE_MINUTES * 6e4) return null;
  if (at.getTime() > now.getTime() + AGREED_CALL_MAX_DAYS * 864e5) return null;
  return at;
}

/** One booked call per conversation and agreed time, however many times it is re-confirmed. */
export function agreedCallKey(conversationId, at) {
  return 'agreed-call:' + conversationId + ':' + at.toISOString().slice(0, 16);
}
