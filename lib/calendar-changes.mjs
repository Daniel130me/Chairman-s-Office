// Cancelling or moving something in the Chairman's calendar, as in any real diary.
//
// Before this, a booked appointment or boardroom meeting could never be called off or
// moved. Now the Chairman can do either, as long as it has not started. Everyone invited
// is told (they remember it), the change appears in Activity, and board meeting
// reminders follow the new time (or stop, when cancelled).

import {transaction, uid} from '../backend/src/db.mjs';
import {localWhen} from './present-moment.mjs';
import {enqueueCharacterMemory} from './character-intelligence.mjs';
import {CalendarConflictError} from './calendar-events.mjs';
import {travelClash, tripsAround} from './travel-conflicts.mjs';

/** How far ahead a meeting may be moved. */
export const MAX_RESCHEDULE_DAYS = 60;

/** Whether an item may still be changed: appointments not yet started, board meetings no one has spoken in. */
export function changeable(kind, item, now = Date.now(), hasTurns = false) {
  if (!item) return false;
  if (kind === 'appointment') return ['confirmed', 'tentative'].includes(item.status) && new Date(item.starts_at).getTime() > now;
  if (kind === 'boardroom') return item.status === 'scheduled' && !hasTurns;
  return false;
}

/** Checks a new start time; returns an error message, or null when it is fine. */
export function rescheduleProblem(startsAt, now = Date.now()) {
  const at = new Date(startsAt).getTime();
  if (!Number.isFinite(at) || at <= now) return 'Choose a future date and time.';
  if (at > now + MAX_RESCHEDULE_DAYS * 864e5) return `Choose a time within the next ${MAX_RESCHEDULE_DAYS} days.`;
  return null;
}

const TABLES = {
  appointment: {table: 'calendar_events', start: 'starts_at'},
  boardroom: {table: 'meetings', start: 'start_at'}
};

/** Loads an item with what is needed to change it. */
async function loadItem(q, userId, kind, id) {
  const spec = TABLES[kind];
  if (!spec) throw Object.assign(new Error('Unknown calendar item.'), {status: 400, expose: true});
  const [item] = await q(`SELECT * FROM ${spec.table} WHERE id=$1 AND user_id=$2 FOR UPDATE`, [id, userId]);
  if (!item) throw Object.assign(new Error('That calendar item is no longer available.'), {status: 404, expose: true});
  const hasTurns = kind === 'boardroom'
    ? (await q('SELECT 1 FROM meeting_turns WHERE meeting_id=$1 AND user_id=$2 LIMIT 1', [id, userId])).length > 0 : false;
  if (!changeable(kind, item, Date.now(), hasTurns)) throw Object.assign(new Error('This has already started or finished, so it can no longer be changed.'), {status: 409, expose: true});
  return item;
}

/** A time as the Chairman's office says it, in the world's own timezone. */
async function when(q, userId, value) {
  const [w] = await q('SELECT timezone FROM worlds WHERE user_id=$1', [userId]);
  return localWhen(value, w?.timezone || 'UTC');
}

/** Tells everyone invited, and records the change in Activity. */
async function announce(q, userId, item, {kind, title, body, change}) {
  const attendees = Array.isArray(item.attendees) ? item.attendees : [];
  await q('INSERT INTO events(id,user_id,world_id,contact_id,kind,title,body) VALUES($1,$2,$3,$4,$5,$6,$7)',
    [uid(), userId, item.world_id, attendees[0] || null, kind, title, body]);
  for (const contactId of attendees) {
    await enqueueCharacterMemory(q, {userId, worldId: item.world_id, contactId, sourceType: 'calendar-change',
      sourceId: item.id + ':' + change + ':' + Date.now(), context: {calendarChange: body, meeting: item.title}});
  }
}

/** Calls off an appointment or a board meeting that has not started. */
export async function cancelCalendarItem({userId, kind, id}) {
  return transaction(async q => {
    const item = await loadItem(q, userId, kind, id);
    const spec = TABLES[kind];
    await q(`UPDATE ${spec.table} SET status='cancelled'${kind === 'appointment' ? ',updated_at=now()' : ''} WHERE id=$1 AND user_id=$2`, [id, userId]);
    await announce(q, userId, item, {kind: 'calendar-cancelled', title: 'Cancelled · ' + item.title,
      body: 'The Chairman cancelled "' + item.title + '", which was due ' + await when(q, userId, item[spec.start]) + '.', change: 'cancelled'});
    return {ok: true};
  });
}

/** Moves an appointment or a board meeting that has not started to a new time. */
export async function rescheduleCalendarItem({userId, kind, id, startsAt}) {
  const problem = rescheduleProblem(startsAt);
  if (problem) throw Object.assign(new Error(problem), {status: 400, expose: true});
  const start = new Date(startsAt);
  return transaction(async q => {
    await q('SELECT pg_advisory_xact_lock(hashtext($1))', [userId]);
    const item = await loadItem(q, userId, kind, id);
    const minutes = kind === 'appointment'
      ? Math.round((new Date(item.ends_at) - new Date(item.starts_at)) / 6e4) : Number(item.duration_minutes) || 60;
    const end = new Date(start.getTime() + minutes * 6e4);
    // The same clash rule as booking, leaving out the item being moved.
    const [clash] = await q(`SELECT title FROM calendar_events WHERE user_id=$1 AND id<>$4 AND status IN ('confirmed','tentative') AND starts_at<$3 AND ends_at>$2
      UNION ALL SELECT title FROM meetings WHERE user_id=$1 AND id<>$4 AND status NOT IN ('cancelled','concluded') AND start_at<$3 AND start_at+(duration_minutes*interval '1 minute')>$2
      LIMIT 1`, [userId, start.toISOString(), end.toISOString(), id]);
    if (clash) throw new CalendarConflictError(clash.title);
    const travel = travelClash({start, end, inPerson: kind === 'boardroom'}, await tripsAround(q, userId, start, end));
    if (travel) throw new CalendarConflictError(travel);
    if (kind === 'appointment') {
      await q('UPDATE calendar_events SET starts_at=$3,ends_at=$4,updated_at=now() WHERE id=$1 AND user_id=$2', [id, userId, start.toISOString(), end.toISOString()]);
    } else {
      // Reminders and the start call follow the new time (lib/meeting-reminders.mjs).
      await q('UPDATE meetings SET start_at=$3,reminder_sent_at=NULL,start_called_at=NULL WHERE id=$1 AND user_id=$2', [id, userId, start.toISOString()]);
    }
    await announce(q, userId, item, {kind: 'calendar-rescheduled', title: 'Moved · ' + item.title,
      body: 'The Chairman moved "' + item.title + '" from ' + await when(q, userId, item[TABLES[kind].start]) + ' to ' + await when(q, userId, start) + '.', change: 'moved'});
    return {ok: true, startsAt: start.toISOString()};
  });
}

