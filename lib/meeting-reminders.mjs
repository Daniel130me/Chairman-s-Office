// Board meeting reminders, the way a real Chairman's office handles them: a heads-up a
// little before, and at the start time the Chief of Staff tells him everyone is in the
// Boardroom. Plain rules and fixed wording: no AI, so they cost nothing and never fail.
//
// Each reminder is sent once (meetings.reminder_sent_at / start_called_at). A reminder
// whose moment has passed is not sent late: a "starts in 15 minutes" alert after the
// start would be wrong, so a late tick skips straight to the start call.
import {sql, uid} from '../backend/src/db.mjs';
import {localWhen} from './present-moment.mjs';

/** Minutes before the start that the heads-up goes out. */
export const REMINDER_LEAD_MINUTES = 15;
/** After the start, how long the Chief of Staff's "we're ready" message may still go out. */
export const START_CALL_WINDOW_MINUTES = 30;
const OPEN_STATUSES = ['scheduled', 'in_progress'];

/**
 * What is due for one meeting now: 'reminder', 'start' or null. Pure.
 * @param {{start_at:string|Date, reminder_sent_at?:any, start_called_at?:any, status:string, has_turns?:boolean}} meeting
 */
export function dueMeetingNotice(meeting, now = Date.now()) {
  // Once anyone has spoken the meeting is under way: no heads-up, no calling him in.
  if (!OPEN_STATUSES.includes(meeting.status) || meeting.has_turns) return null;
  const start = new Date(meeting.start_at).getTime();
  if (!Number.isFinite(start)) return null;
  const minutesToStart = (start - now) / 60e3;
  if (minutesToStart <= 0) {
    return !meeting.start_called_at && -minutesToStart <= START_CALL_WINDOW_MINUTES ? 'start' : null;
  }
  return !meeting.reminder_sent_at && minutesToStart <= REMINDER_LEAD_MINUTES ? 'reminder' : null;
}

/** Fixed, in-world wording. Pure. */
export function reminderText(meeting, timezone, now = Date.now()) {
  const minutes = Math.max(1, Math.round((new Date(meeting.start_at).getTime() - now) / 60e3));
  return {title: 'Board meeting in ' + minutes + ' min', body: meeting.title + ' · ' + localWhen(meeting.start_at, timezone) + ' · ' + meeting.attendee_count + ' attending'};
}
export function startCallText(meeting) {
  return 'Chairman, everyone is in the Boardroom for "' + meeting.title + '". We are ready when you are.';
}

/** Engine stage: sends what is due. Returns how many notices went out. */
export async function processMeetingReminders(userId, now = Date.now()) {
  const meetings = await sql(`SELECT m.id,m.world_id,m.title,m.start_at,m.status,m.reminder_sent_at,m.start_called_at,
      jsonb_array_length(coalesce(m.attendees,'[]'::jsonb)) AS attendee_count,w.timezone,
      EXISTS(SELECT 1 FROM meeting_turns t WHERE t.meeting_id=m.id AND t.user_id=m.user_id) AS has_turns
    FROM meetings m JOIN worlds w ON w.id=m.world_id AND w.user_id=m.user_id
    WHERE m.user_id=$1 AND m.status=ANY($2::text[])
      AND m.start_at BETWEEN now()-make_interval(mins=>$3) AND now()+make_interval(mins=>$4)`,
  [userId, OPEN_STATUSES, START_CALL_WINDOW_MINUTES, REMINDER_LEAD_MINUTES]);
  let sent = 0;
  for (const m of meetings) {
    const due = dueMeetingNotice(m, now);
    if (due === 'reminder') {
      // Claim first, so two overlapping ticks cannot both send it.
      const [claimed] = await sql('UPDATE meetings SET reminder_sent_at=now() WHERE id=$1 AND user_id=$2 AND reminder_sent_at IS NULL RETURNING id', [m.id, userId]);
      if (!claimed) continue;
      const text = reminderText(m, m.timezone, now);
      await sql('INSERT INTO events(id,user_id,world_id,kind,title,body) VALUES($1,$2,$3,$4,$5,$6)', [uid(), userId, m.world_id, 'meeting-reminder', text.title, text.body]);
      sent++;
    } else if (due === 'start') {
      const [claimed] = await sql('UPDATE meetings SET start_called_at=now(),reminder_sent_at=coalesce(reminder_sent_at,now()) WHERE id=$1 AND user_id=$2 AND start_called_at IS NULL RETURNING id', [m.id, userId]);
      if (!claimed) continue;
      // From the Chief of Staff when there is one; otherwise the alert alone.
      const [chief] = await sql("SELECT id,name FROM contacts WHERE user_id=$1 AND world_id=$2 AND kind='internal' AND title='Chief of Staff' LIMIT 1", [userId, m.world_id]);
      if (chief) {
        await sql("INSERT INTO messages(id,user_id,world_id,contact_id,direction,channel,body) VALUES($1,$2,$3,$4,'incoming','chat',$5)", [uid(), userId, m.world_id, chief.id, startCallText(m)]);
      }
      await sql('INSERT INTO events(id,user_id,world_id,kind,title,body) VALUES($1,$2,$3,$4,$5,$6)',
        [uid(), userId, m.world_id, 'meeting-starting', 'Board meeting starting', m.title + (chief ? ' · ' + chief.name + ': the board is ready' : ' · the board is ready')]);
      sent++;
    }
  }
  return sent;
}
