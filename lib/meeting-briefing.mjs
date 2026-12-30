// What a person's briefing says about the boardroom meetings they are invited to.
//
// The authoritative record, not a guess: when the meeting is, whether it has started,
// who has spoken and who has not, and whether the Chairman concluded it (with its
// minutes). Without this, a meeting that ran past its slot vanished from the briefing
// and people invented how it went ("we wrapped, everyone attended"). Pure, so tested.

import {localWhen} from './present-moment.mjs';

/** How long after its start a meeting stays in briefings, concluded or not. */
export const MEETING_BRIEFING_DAYS = 3;
/** Characters of a concluded meeting's minutes a briefing carries. */
export const MEETING_MINUTES_CHARS = 600;

/** The meeting's state in words a briefing can repeat exactly. */
export function meetingState(meeting, now = Date.now()) {
  const start = Date.parse(meeting.start_at);
  if (meeting.status === 'concluded') return 'concluded by the Chairman';
  if (Number.isFinite(start) && start > now) return 'booked, not started yet';
  if ((meeting.spoke || []).length || Number(meeting.chairman_turns) > 0) return 'started, still open: the Chairman has not concluded it';
  return 'was due to start but has not been opened';
}

/**
 * One meeting as a briefing entry.
 * @param {object} meeting  title, start_at, status, guests[], spoke[], chairman_turns, minutes
 * @param {string} timezone the world's timezone
 */
export function meetingBriefingEntry(meeting, timezone, now = Date.now()) {
  const guests = meeting.guests || [];
  const spoke = meeting.spoke || [];
  const state = meetingState(meeting, now);
  const entry = {title: meeting.title, when: localWhen(meeting.start_at, timezone), state, guests};
  // Who has and has not spoken only matters once it has started.
  if (state.startsWith('started') || meeting.status === 'concluded') {
    entry.spoke = spoke;
    entry.not_yet_heard = guests.filter(name => !spoke.includes(name));
  }
  if (meeting.status === 'concluded' && meeting.minutes) {
    entry.minutes = String(meeting.minutes).replace(/\s+/g, ' ').trim().slice(0, MEETING_MINUTES_CHARS);
  }
  return entry;
}

/** The rule that goes with the entries, so the record is repeated and never embellished. */
export const MEETING_RECORD_RULE =
  'Say only what this record shows about a meeting: whether it has started, who has spoken, ' +
  'and whether it was concluded. Never say a meeting wrapped up, that everyone attended, or what ' +
  'was agreed, unless the record says it was concluded and its minutes say so.';
