// What the people-facing executives know about staff and payroll.
//
// The HR Director told the Chairman she did not have the headcount or the next payroll
// date: no briefing carried staff or payroll records, only the books (finance roles).
// Worked out in code from the records, so the figures are exact. Pure summary plus one
// small set of queries.

import {sql} from '../backend/src/db.mjs';
import {payrollMonth} from './auto-payroll.mjs';
import {firstWorkingDay,countryOf} from './important-dates.mjs';

/** Money to the cent, as payroll is paid: "USD 25,555.55". */
export function exactDollars(value) {
  const n = Number(value);
  return Number.isFinite(n) ? 'USD ' + n.toLocaleString('en-US', {minimumFractionDigits: 2, maximumFractionDigits: 2}) : 'unavailable';
}

/** Roles that get the people briefing. */
export const PEOPLE_ROLES = /human resources|chief of staff|chief operating/i;
/** Days back that count as recent hires and departures. */
export const RECENT_STAFF_DAYS = 30;

const monthName = period => {
  const [y, m] = String(period).split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleString('en-GB', {month: 'long', year: 'numeric', timeZone: 'UTC'});
};

/**
 * The people summary. Payroll pays each completed month once it ends (lib/auto-payroll.mjs),
 * so the next run is this month's, early next month. Pure.
 */
export function peopleSummary({staff = [], lastRun = null, changes = [], country = null}, now = new Date()) {
  const current = payrollMonth(now, 0);
  // Paid on the next month's first working day, like the payroll run itself.
  const nextMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
  const payDay = firstWorkingDay(country, nextMonth.getUTCFullYear(), nextMonth.getUTCMonth() + 1);
  const yearly = staff.reduce((sum, s) => sum + (Number(s.annual_salary) || 0), 0);
  return {
    headcount: staff.length,
    staff: staff.map(s => ({name: s.name, job_title: s.job_title, company: s.company})),
    yearly_salaries: exactDollars(yearly),
    // A full month's payroll: the last run can be part of a month (people hired mid-month).
    full_month_payroll: exactDollars(Math.round(yearly / 12 * 100) / 100),
    last_payroll: lastRun ? {month: monthName(lastRun.period_month), people: lastRun.employee_count,
      total: exactDollars(lastRun.total), paid_on: new Date(lastRun.paid_at).toISOString().slice(0, 10)} : null,
    next_payroll: {month: monthName(current), paid_on: payDay},
    recent_changes: changes.map(c => ({name: c.name, change: c.status === 'active' ? 'hired' : 'left', on: new Date(c.at).toISOString().slice(0, 10)}))
  };
}

/** The people briefing for one user. */
export async function peopleBriefing(userId, now = new Date()) {
  const [staff, runs, changes] = await Promise.all([
    sql(`SELECT c.name, e.job_title, e.annual_salary, co.name AS company FROM employment_records e
      JOIN contacts c ON c.id=e.contact_id AND c.user_id=e.user_id LEFT JOIN companies co ON co.id=e.company_id AND co.user_id=e.user_id
      WHERE e.user_id=$1 AND e.status='active' ORDER BY c.name`, [userId]),
    sql(`SELECT period_month, employee_count, total, paid_at FROM payroll_runs WHERE user_id=$1 AND status='paid'
      ORDER BY period_month DESC, paid_at DESC LIMIT 1`, [userId]),
    sql(`SELECT c.name, e.status, coalesce(e.terminated_at, e.hired_at) AS at FROM employment_records e
      JOIN contacts c ON c.id=e.contact_id AND c.user_id=e.user_id
      WHERE e.user_id=$1 AND coalesce(e.terminated_at, e.hired_at) > now()-($2::int*interval '1 day') ORDER BY at DESC LIMIT 5`,
    [userId, RECENT_STAFF_DAYS])
  ]);
  const [world] = await sql('SELECT region FROM worlds WHERE user_id=$1 LIMIT 1', [userId]);
  return peopleSummary({staff, lastRun: runs[0] || null, changes, country: countryOf(world?.region)}, now);
}
