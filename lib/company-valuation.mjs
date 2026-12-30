// A company's live valuation, worked out from its books every time it is read.
//
// The stored valuation is what the company was worth when the world began. Since then:
//   - its sales pace has changed (market moves, competitors, contracts won), and
//   - it has built up or burned cash.
// So:  live = starting valuation × (current yearly sales pace ÷ starting yearly sales)
//             + (cash now − opening cash)
// The pace is the last RECENT_DAYS of recorded revenue, annualised. Never stored, so it
// cannot go stale. Pure, so every case is tested.

/** Days of recent revenue that set the current sales pace. */
export const RECENT_DAYS = 30;
/**
 * Limits on how far the sales pace can move the revenue part of a valuation (0.25× to 4×
 * the start). NON-STANDARD guard: one very large contract or a dry month should not
 * multiply or wipe out a company's value on its own.
 */
export const PACE_FLOOR = 0.25, PACE_CEILING = 4;

const num = value => {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
};
const round2 = n => Math.round(n * 100) / 100;

/**
 * @param {object} row  base_valuation, annual_sales_assumption, recent_revenue, recent_days,
 *                      cash, opening_cash (strings or numbers, as the database returns them)
 * @returns {{valuation:number, sales_pace:number|null}}  sales_pace: the yearly pace, or null
 *                      when there is no starting sales figure or no recent days to measure
 */
export function liveValuation(row) {
  const base = Math.max(0, num(row.base_valuation));
  const startSales = num(row.annual_sales_assumption);
  const days = num(row.recent_days);
  const cashChange = num(row.cash) - num(row.opening_cash);
  if (startSales <= 0 || days <= 0) {
    return {valuation: round2(Math.max(0, base + cashChange)), sales_pace: null};
  }
  const pace = num(row.recent_revenue) / days * 365;
  const ratio = Math.min(PACE_CEILING, Math.max(PACE_FLOOR, pace / startSales));
  return {valuation: round2(Math.max(0, base * ratio + cashChange)), sales_pace: round2(pace)};
}

/** A statement row with its live valuation in place of the starting one (kept as base_valuation). */
export function withLiveValuation(row) {
  const {valuation, sales_pace} = liveValuation(row);
  return {...row, valuation: String(valuation), sales_pace: sales_pace === null ? null : String(sales_pace)};
}
