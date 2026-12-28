// World engine stage: each company pays its people for every completed month, the
// way a finance team runs payroll without the Chairman pressing a button.
//
// It reuses runPayroll (lib/operations.mjs), so prorating, HR checks, ledger posting
// and payslips are identical to a manual run, and it is idempotent per company and
// month. Code only: no AI.

import {sql} from '../backend/src/db.mjs';
import {runPayroll} from './operations.mjs';
import {EconomyError} from './economy-rules.mjs';

/** How many past months a pass may catch up, so a long gap never floods the ledger. */
const MAX_CATCH_UP_MONTHS = 3;

/** 'YYYY-MM' for the month `offset` months before the current UTC month. */
export function payrollMonth(now, offset) {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - offset, 1));
  return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0');
}

/**
 * Completed months (oldest first) that may still need paying, from the month the
 * company's first employee joined, capped at MAX_CATCH_UP_MONTHS.
 */
export function duePayrollMonths(firstHiredAt, now = new Date()) {
  const firstMonth = payrollMonth(new Date(firstHiredAt), 0);
  const months = [];
  for (let offset = 1; offset <= MAX_CATCH_UP_MONTHS; offset++) {
    const month = payrollMonth(now, offset);
    if (month < firstMonth) break;
    months.unshift(month);
  }
  return months;
}

/** Runs any unpaid payroll for completed months. Returns how many runs were made. */
export async function processAutoPayroll(userId) {
  const companies = await sql(
    `SELECT e.company_id, min(e.hired_at) first_hired_at,
       array(SELECT period_month FROM payroll_runs p WHERE p.user_id=$1 AND p.company_id=e.company_id) paid
     FROM employment_records e JOIN companies c ON c.id=e.company_id AND c.user_id=e.user_id AND c.disposed_at IS NULL
     WHERE e.user_id=$1 GROUP BY e.company_id`,
    [userId]
  );
  let runs = 0;
  for (const company of companies) {
    const paid = new Set(company.paid || []);
    for (const periodMonth of duePayrollMonths(company.first_hired_at)) {
      if (paid.has(periodMonth)) continue;
      try {
        await runPayroll({id: userId}, {companyId: company.company_id, periodMonth});
        runs++;
      } catch (error) {
        // 409s are business states (an HR change pending, nobody payable): retry next pass.
        if (!(error instanceof EconomyError)) throw error;
      }
    }
  }
  return runs;
}
