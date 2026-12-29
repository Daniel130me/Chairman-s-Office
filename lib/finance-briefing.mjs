// The figures a finance executive (CFO, COO, Chief of Staff) carries into a conversation.
//
// Worked out in code and kept short, so every company and the group totals always fit.
// The raw ledger rows used to be squeezed into a fixed character budget, which cut off
// after a company or two, and the CFO then added up a partial list.
import {sql} from '../backend/src/db.mjs';
import {companyStatementRows} from './economy.mjs';

const EXPENSE_ACCOUNTS = ['expense', 'payroll_expense', 'cost_of_goods_sold', 'tax_expense', 'depreciation_expense', 'interest_expense'];

/** Whole dollars, the way an executive says them: "USD 200,856,406". */
export function dollars(value) {
  const n = Number(value);
  return Number.isFinite(n) ? 'USD ' + Math.round(n).toLocaleString('en-US') : 'unavailable';
}

/**
 * One line per company and a group total line. Pure.
 * @param {Array<{name:string,cash:any,revenue:any,expenses:any,receivables?:any,payables?:any}>} rows  since records began
 * @param {Map<string,{revenue:number,expenses:number}>} monthByName  this month so far
 */
export function financeSummary(rows, monthByName = new Map(), monthLabel = 'this month') {
  const total = {cash: 0, revenue: 0, expenses: 0, monthRevenue: 0, monthExpenses: 0};
  const lines = rows.map(r => {
    const cash = Number(r.cash) || 0, revenue = Number(r.revenue) || 0, expenses = Number(r.expenses) || 0;
    const month = monthByName.get(r.name) || {revenue: 0, expenses: 0};
    total.cash += cash; total.revenue += revenue; total.expenses += expenses;
    total.monthRevenue += month.revenue; total.monthExpenses += month.expenses;
    return r.name + ': cash ' + dollars(cash) + '; since records began revenue ' + dollars(revenue) + ', costs ' + dollars(expenses)
      + ', net ' + dollars(revenue - expenses) + '; ' + monthLabel + ' revenue ' + dollars(month.revenue) + ', costs ' + dollars(month.expenses)
      + ', net ' + dollars(month.revenue - month.expenses);
  });
  lines.push('Group total (' + rows.length + ' companies): cash ' + dollars(total.cash) + '; since records began net ' + dollars(total.revenue - total.expenses)
    + '; ' + monthLabel + ' revenue ' + dollars(total.monthRevenue) + ', costs ' + dollars(total.monthExpenses) + ', net ' + dollars(total.monthRevenue - total.monthExpenses));
  return lines.join(' | ');
}

/** The summary for a user's companies, this month taken in the world's timezone. */
export async function financeBriefing(userId, timezone = 'UTC') {
  const rows = await companyStatementRows(sql, userId);
  const month = await sql(`SELECT c.name,
      coalesce(sum(j.amount) FILTER (WHERE j.credit='revenue'),0)-coalesce(sum(j.amount) FILTER (WHERE j.debit='revenue'),0) AS revenue,
      coalesce(sum(j.amount) FILTER (WHERE j.debit=ANY($3::text[])),0)-coalesce(sum(j.amount) FILTER (WHERE j.credit=ANY($3::text[])),0) AS expenses
    FROM companies c JOIN economy_journal j ON j.company_id=c.id AND j.user_id=c.user_id
    WHERE c.user_id=$1 AND c.disposed_at IS NULL
      AND j.effective_at >= (date_trunc('month', now() AT TIME ZONE $2) AT TIME ZONE $2)
    GROUP BY c.name`, [userId, timezone, EXPENSE_ACCOUNTS]);
  const monthByName = new Map(month.map(m => [m.name, {revenue: Number(m.revenue) || 0, expenses: Number(m.expenses) || 0}]));
  const label = 'this month (' + new Intl.DateTimeFormat('en-GB', {timeZone: timezone, month: 'long'}).format(new Date()) + ' to date)';
  return financeSummary(rows, monthByName, label);
}
