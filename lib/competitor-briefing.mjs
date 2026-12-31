// What every executive knows about the competition: which rivals are pressing hardest
// now, and their latest moves with the company each one hit.
//
// Competitor moves change the group's sales and costs (lib/market-engine.mjs) and show in
// the Intelligence app, but no briefing carried them, so the Chief Commercial Officer told
// the Chairman he had "no clear picture of any rival". Two small queries, no AI.

import {sql} from '../backend/src/db.mjs';
import {CURRENT_PRESSURE_SQL, QUIET_PRESSURE} from './competitor-pressure.mjs';
import {localWhen} from './present-moment.mjs';

/** Moves and rivals a briefing carries, and how far back moves count. */
export const COMPETITOR_MOVES = 4, COMPETITOR_RIVALS = 3, COMPETITOR_MOVE_DAYS = 30;

/** "sales −0.30%, costs +0.50%" from basis points; empty when a move had no effect. */
export function impactWords(revenueBps, expenseBps) {
  const part = (label, bps) => {
    const n = Number(bps) || 0;
    return n ? label + ' ' + (n > 0 ? '+' : '−') + (Math.abs(n) / 100).toFixed(2) + '%' : '';
  };
  return [part('sales', revenueBps), part('costs', expenseBps)].filter(Boolean).join(', ');
}

/** The competition as a briefing entry, or null when nobody is pressing and nothing moved. */
export async function competitorActivity(userId, timezone) {
  const [rivals, moves] = await Promise.all([
    sql(`SELECT o.name, o.sector, ${CURRENT_PRESSURE_SQL} AS pressure FROM external_organizations o
      WHERE o.user_id=$1 AND o.status='active' AND ${CURRENT_PRESSURE_SQL} > $2
      ORDER BY pressure DESC LIMIT $3`, [userId, QUIET_PRESSURE, COMPETITOR_RIVALS]),
    sql(`SELECT m.title, m.created_at, m.revenue_impact_bps, m.expense_impact_bps, o.name AS rival, c.name AS company
      FROM market_moves m LEFT JOIN external_organizations o ON o.id=m.organization_id AND o.user_id=m.user_id
      LEFT JOIN companies c ON c.id=m.company_id AND c.user_id=m.user_id
      WHERE m.user_id=$1 AND m.created_at > now()-($2::int*interval '1 day') ORDER BY m.created_at DESC LIMIT $3`,
    [userId, COMPETITOR_MOVE_DAYS, COMPETITOR_MOVES])
  ]);
  if (!rivals.length && !moves.length) return null;
  return {
    pressing_hardest: rivals.map(r => ({rival: r.name, sector: r.sector, pressure: Number(r.pressure)})),
    latest_moves: moves.map(m => ({rival: m.rival, move: m.title, when: localWhen(m.created_at, timezone),
      hit: m.company, effect: impactWords(m.revenue_impact_bps, m.expense_impact_bps)}))
  };
}
