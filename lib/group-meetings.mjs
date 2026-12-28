// Group meetings arranged by text: "Amara, set up a meeting with all the executives
// tomorrow at 10 to review progress". The Chairman's own people turn this into a
// Boardroom meeting (createMeeting in backend/src/world.mjs), which then appears in
// his Calendar and Boardroom; when he opens it, every attendee speaks in turn.
//
// One-to-one meetings stay with lib/calendar-actions.mjs. This module only takes
// requests for several people at once.

import {sql} from '../backend/src/db.mjs';
import {ask} from '../backend/src/ai.mjs';

/** Most people in one Boardroom meeting: the full leadership team plus a guest or two. */
export const MAX_MEETING_ATTENDEES = 10;
/** Minutes a meeting lasts when he names no length. */
const DEFAULT_DURATION_MINUTES = 45;
/** How far ahead a meeting may be booked. */
const MAX_DAYS_AHEAD = 30;
/** When no time is named, the meeting goes this far out, on the hour. */
const DEFAULT_LEAD_MINUTES = 60;

// A cheap prefilter so ordinary texts never pay for the AI parser.
const MEETING_WORDS = /\b(meeting|meet|session|town ?hall|all[- ]hands|board ?room|get together|sit[- ]down|briefing|review)\b/i;
const GROUP_WORDS = /\b(all|everyone|everybody|executives|leadership|management|team|staff|employees|board|together|heads|directors)\b/i;

/** True when a text might ask for a meeting of several people. */
export function mayBeGroupMeeting(text) {
  const value = String(text || '');
  return MEETING_WORDS.test(value) && GROUP_WORDS.test(value);
}

/**
 * Validates the AI parser's reading. Returns null when unusable, so ask() moves on.
 *   attendees: 'everyone', 'company:<name>', or a person's name or job title
 *   startsAt: an ISO time with offset, or '' when he named none
 */
export function parseGroupMeeting(raw) {
  if (!raw || typeof raw !== 'object') return null;
  if (raw.isGroupMeeting !== true) return {isGroupMeeting: false};
  const title = String(raw.title || '').replace(/\s+/g, ' ').trim().slice(0, 140);
  const attendees = Array.isArray(raw.attendees)
    ? raw.attendees.map(a => String(a || '').trim().slice(0, 120)).filter(Boolean).slice(0, MAX_MEETING_ATTENDEES * 2)
    : [];
  if (!title || !attendees.length) return null;
  const minutes = Number(raw.durationMinutes);
  return {
    isGroupMeeting: true,
    title,
    attendees,
    startsAt: String(raw.startsAt || '').trim(),
    durationMinutes: Number.isFinite(minutes) && minutes >= 10 ? Math.min(Math.round(minutes), 120) : DEFAULT_DURATION_MINUTES
  };
}

/**
 * The meeting's start: the time he named if it is sensible, otherwise the next
 * full hour at least DEFAULT_LEAD_MINUTES away. "Now" (within five minutes) is allowed.
 */
export function meetingStart(startsAt, now = Date.now()) {
  const named = Date.parse(startsAt);
  if (Number.isFinite(named) && named >= now - 5 * 60e3 && named <= now + MAX_DAYS_AHEAD * 86400e3) {
    return new Date(Math.max(named, now)).toISOString();
  }
  const start = new Date(now + DEFAULT_LEAD_MINUTES * 60e3);
  start.setUTCMinutes(0, 0, 0);
  if (start.getTime() < now + DEFAULT_LEAD_MINUTES * 60e3) start.setUTCHours(start.getUTCHours() + 1);
  return start.toISOString();
}

/**
 * Turns labels into people. 'everyone' is every active employee; 'company:<name>'
 * is that company's employees; anything else is matched to one employee by name or title.
 */
export function resolveAttendees(labels, staff) {
  const chosen = new Map();
  const add = person => person && chosen.size < MAX_MEETING_ATTENDEES && chosen.set(person.id, person);
  for (const label of labels) {
    const lower = label.toLowerCase();
    if (/^(everyone|everybody|all)$/.test(lower)) staff.forEach(add);
    else if (lower.startsWith('company:')) {
      const name = lower.slice('company:'.length).trim();
      staff.filter(p => name && p.company_name.toLowerCase().includes(name)).forEach(add);
    } else {
      add(staff.find(p => p.name.toLowerCase() === lower)
        || staff.find(p => p.title.toLowerCase() === lower)
        || (lower.length >= 3 ? staff.find(p => p.title.toLowerCase().includes(lower.replace(/^the /, ''))) : null)
        || staff.find(p => p.name.toLowerCase().split(' ')[0] === lower.split(' ')[0]));
    }
  }
  return [...chosen.values()];
}

const PARSER_RULES = [
  'You read one message the Chairman sent to one of his executives and decide whether he wants a meeting of several people arranged (in the boardroom, by call or in person).',
  'Return JSON only: {"isGroupMeeting":true|false,"title":"","attendees":[],"startsAt":"","durationMinutes":null}.',
  'isGroupMeeting is false for one-to-one meetings, questions about meetings, or anything else.',
  'title: a short meeting title naming its purpose, e.g. "Quarterly progress review".',
  'attendees: "everyone" for all executives or all staff; "company:<company name>" for one company\'s people; otherwise names or job titles from the directory. Include the person being messaged only if he says so or says "everyone".',
  'startsAt: ISO 8601 with the world\'s UTC offset, worked out from "now" and the world timezone ("tomorrow at 10" -> that date at 10:00). "now" or "right away" -> the current time. Empty if he names no time.',
  'durationMinutes: only if he names a length; otherwise null. Never invent people.'
].join(' ');

/**
 * Arranges a group meeting from a text, when that is what it asks for.
 * createMeeting is passed in to avoid a circular import with world.mjs.
 * @returns {Promise<null|{meeting:object,note:string}>}
 */
export async function routeGroupMeeting({user, world, contact, body, createMeeting}) {
  if (contact.kind !== 'internal' || !mayBeGroupMeeting(body)) return null;
  const staff = await sql(
    `SELECT c.id, c.name, c.title, co.name company_name FROM employment_records e
     JOIN contacts c ON c.id=e.contact_id AND c.user_id=e.user_id
     JOIN companies co ON co.id=e.company_id AND co.user_id=e.user_id AND co.disposed_at IS NULL
     WHERE e.user_id=$1 AND e.world_id=$2 AND e.status='active' ORDER BY c.name`,
    [user.id, world.id]
  );
  if (!staff.length) return null;
  const intent = await ask(PARSER_RULES, JSON.stringify({
    chairmanMessage: body,
    messagedPerson: {name: contact.name, title: contact.title},
    now: new Date().toISOString(),
    worldTimezone: world.timezone,
    companies: [...new Set(staff.map(p => p.company_name))],
    directory: staff.map(p => ({name: p.name, title: p.title, company: p.company_name}))
  }), {json: true, fallback: null, validate: parseGroupMeeting});
  if (!intent?.isGroupMeeting) return null;
  const attendees = resolveAttendees(intent.attendees, staff);
  if (attendees.length < 2) return null; // one person is a one-to-one: leave it to the calendar flow
  const startAt = meetingStart(intent.startsAt);
  const meeting = await createMeeting(user, {
    title: intent.title, attendees: attendees.map(p => p.id), start_at: startAt, duration_minutes: intent.durationMinutes
  });
  const when = new Intl.DateTimeFormat('en-GB', {
    timeZone: world.timezone || 'UTC', weekday: 'long', hour: '2-digit', minute: '2-digit'
  }).format(new Date(startAt));
  const names = attendees.map(p => p.name.split(' ')[0]);
  return {
    meeting,
    note: 'Recorded just now (authoritative): you have arranged "' + intent.title + '" for ' + when + ' with '
      + names.join(', ') + '. It is in his calendar and the boardroom. Confirm briefly, naming the time.'
  };
}
