// How what the Chairman does moves each person's standing with him: the trust,
// respect, loyalty, tension and reputation shown under "Where you stand".
//
// Plain rules, no AI: every change comes from something recorded in the world (a call
// he missed, a proposal he backed, a report they delivered), so it can be explained on
// the contact card and checked. Pure, so every rule is unit-tested.

const clamp = n => Math.max(0, Math.min(100, Math.round(n)));

/** The five standing figures, in the order the ledger stores them. */
export const STANDING_KEYS = Object.freeze(['trust', 'respect', 'tension', 'loyalty', 'reputation']);

/** Starting values for a person whose figures were never set. */
const DEFAULTS = Object.freeze({trust: 60, respect: 55, tension: 10, loyalty: 55, reputation: 55});

/**
 * What each kind of event does. Deliberately small steps: standing is built or lost
 * over many events, never by one. Reputation is the person's own standing (their
 * record), so it moves only with their work and the Chairman's judgment of it.
 */
export const STANDING_DELTAS = Object.freeze({
  'call-missed':         {trust: -1, tension: 2, loyalty: -1},
  'call-declined':       {trust: -1, respect: -1, tension: 2, loyalty: -1},
  'call-held':           {trust: 1, tension: -1, loyalty: 1},
  'message-ignored':     {trust: -1, tension: 1},
  'proposal-approved':   {trust: 2, respect: 1, tension: -1, loyalty: 2},
  'proposal-rejected':   {tension: 2, loyalty: -1},
  'work-delivered':      {reputation: 1},
  'assessment-positive': {trust: 1, loyalty: 2, reputation: 2},
  'assessment-negative': {tension: 3, loyalty: -2, reputation: -2},
  'neglected':           {tension: 1, loyalty: -2}
});

/**
 * Most any one figure can move for one person in one day, either way. A run of
 * missed calls on a bad day dents a relationship; it does not end it.
 */
export const DAILY_CAP = 6;

/** Days of history the ledger looks back over, so old events do not resurface. */
export const LOOKBACK_DAYS = 30;
/** A message of theirs left this long without a word back counts as ignored. */
export const IGNORED_AFTER_HOURS = 48;
/** An employee this long without a message or call from the Chairman feels neglected. */
export const NEGLECT_DAYS = 14;

/**
 * Standing after one event.
 * @param {object} before        the person's current figures (missing ones take defaults)
 * @param {string} kind          a key of STANDING_DELTAS
 * @param {object} usedToday     net change already applied to each figure on the event's day
 * @returns {{before:object, after:object, applied:object}|null}  null for an unknown kind
 */
export function standingAfter(before, kind, usedToday = {}) {
  const delta = STANDING_DELTAS[kind];
  if (!delta) return null;
  const start = {}, after = {}, applied = {};
  for (const key of STANDING_KEYS) {
    const value = Number(before?.[key]);
    start[key] = Number.isFinite(value) ? clamp(value) : DEFAULTS[key];
    const used = Number(usedToday[key]) || 0;
    // Room left today in the direction of this change.
    const wanted = delta[key] || 0;
    const room = wanted > 0 ? Math.max(0, DAILY_CAP - used) : Math.max(0, DAILY_CAP + used);
    const step = Math.sign(wanted) * Math.min(Math.abs(wanted), room);
    after[key] = clamp(start[key] + step);
    applied[key] = after[key] - start[key];
  }
  return {before: start, after, applied};
}

/** Net change per figure across ledger rows (before/after pairs). */
export function netChange(rows) {
  const total = {};
  for (const row of rows) {
    for (const key of STANDING_KEYS) {
      const diff = (Number(row.after_state?.[key]) || 0) - (Number(row.before_state?.[key]) || 0);
      if (Number.isFinite(diff) && diff) total[key] = (total[key] || 0) + diff;
    }
  }
  return total;
}

/** True when an event changed nothing (every figure was already at its daily limit). */
export const changedNothing = applied => STANDING_KEYS.every(key => !applied[key]);
