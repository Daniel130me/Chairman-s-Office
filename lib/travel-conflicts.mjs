// Bookings that clash with the Chairman's travel, as a real office would refuse them:
//  - nothing while he is flying (FLIGHT_BUFFER_HOURS either side of departure or return,
//    the same window the travel monitor uses: lib/executive-experience-rules.mjs);
//  - no in-person (Boardroom) meeting while he is away at all.
// Calls and appointments while he is away but not flying are fine.

/** Hours either side of a flight when nothing can be booked. */
export const FLIGHT_BUFFER_HOURS = 2;

/**
 * Why a booking from start to end clashes with these trips, or null. Pure.
 * @param {{start:Date|string, end:Date|string, inPerson?:boolean}} slot
 * @param {Array<{title:string, destination:string, origin:string, depart_at:string, return_at?:string, trip_type:string}>} trips
 */
export function travelClash({start, end, inPerson = false}, trips = []) {
  const s = new Date(start).getTime(), e = new Date(end).getTime(), buffer = FLIGHT_BUFFER_HOURS * 36e5;
  for (const t of trips) {
    const depart = Date.parse(t.depart_at), back = t.return_at ? Date.parse(t.return_at) : null;
    const place = t.trip_type === 'personal' ? 'your personal trip' : 'your trip to ' + t.destination;
    const flying = at => Number.isFinite(at) && s < at + buffer && e > at - buffer;
    if (flying(depart)) return 'your flight for ' + place;
    if (back && flying(back)) return 'your flight home from ' + (t.trip_type === 'personal' ? 'your personal trip' : t.destination);
    if (inPerson && s < (back ?? depart + 864e5) && e > depart) return place + ' (you will be away)';
  }
  return null;
}

/** His trips that could touch a booking window (planned or booked, not cancelled). */
export async function tripsAround(q, userId, start, end) {
  return q(`SELECT title,origin,destination,depart_at,return_at,trip_type FROM travel_trips
    WHERE user_id=$1 AND status IN ('planning','booked')
      AND depart_at < $3::timestamptz + interval '1 day' AND coalesce(return_at, depart_at + interval '1 day') > $2::timestamptz - interval '1 day'`,
  [userId, new Date(start).toISOString(), new Date(end).toISOString()]);
}
