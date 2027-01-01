// What the Chairman's own people know of his travel, as a real office does: where he is
// going and when, so nobody books him on a flight or rings him at 3 a.m. in London.
// Outsiders are never told. For a personal trip staff know only that he is away.

import {sql} from '../backend/src/db.mjs';
import {localWhen} from './present-moment.mjs';

/** How far ahead his people know his travel plans. */
export const TRAVEL_BRIEFING_DAYS = 14;

/** One trip as his staff would put it. Pure. */
export function tripLine(trip, timezone) {
  const when = 'leaving ' + localWhen(trip.depart_at, timezone) + (trip.return_at ? ', back ' + localWhen(trip.return_at, timezone) : '');
  return trip.trip_type === 'personal'
    ? 'Away on a personal trip (' + when + ')'
    : trip.title + ': ' + trip.origin + ' to ' + trip.destination + ' (' + when + '; ' + (trip.status === 'booked' ? 'booked' : 'being planned') + ')';
}

/** His trips under way or starting within TRAVEL_BRIEFING_DAYS, for an internal contact's briefing; '' when none. */
export async function travelBriefing(userId, timezone) {
  const trips = await sql(`SELECT trip_type,title,origin,destination,depart_at,return_at,status FROM travel_trips
    WHERE user_id=$1 AND status IN ('planning','booked') AND depart_at < now()+($2::int*interval '1 day')
      AND coalesce(return_at, depart_at+interval '1 day') > now() ORDER BY depart_at LIMIT 4`, [userId, TRAVEL_BRIEFING_DAYS]);
  return trips.map(t => tripLine(t, timezone)).join(' | ');
}
