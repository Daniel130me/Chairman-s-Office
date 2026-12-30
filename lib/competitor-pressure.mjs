// How hard a competitor is pressing the group right now.
//
// Each move a competitor makes raises its pressure (lib/market-engine.mjs). Without
// moves the pressure eases back towards the quiet level, so a rival that has gone silent
// stops looking like a mounting threat. Eased on read (and folded in at the next move),
// so nothing needs a daily job and the figure is never stale.

/** The level a quiet competitor eases back to, never below where it started. */
export const QUIET_PRESSURE = 25;
/** Points of pressure eased for each full week without a move. */
export const EASE_PER_WEEK = 3;
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

/** Current pressure: the stored figure eased by the weeks since the competitor's last move. Pure. */
export function currentPressure(org, now = Date.now()) {
  const stored = Number(org?.competitive_pressure);
  if (!Number.isFinite(stored)) return 0;
  const last = Date.parse(org?.last_move_at);
  if (!Number.isFinite(last)) return stored; // never moved: nothing to ease from
  const weeks = Math.max(0, Math.floor((now - last) / WEEK_MS));
  return Math.max(Math.min(stored, QUIET_PRESSURE), stored - EASE_PER_WEEK * weeks);
}

/** The same ease as SQL, for ordering and for folding in at the next move ($ placeholders not used). */
export const CURRENT_PRESSURE_SQL = `(CASE WHEN o.last_move_at IS NULL THEN o.competitive_pressure
  ELSE greatest(least(o.competitive_pressure, ${QUIET_PRESSURE}),
    o.competitive_pressure - ${EASE_PER_WEEK} * floor(extract(epoch FROM now()-o.last_move_at) / ${WEEK_MS / 1000})::int) END)`;
