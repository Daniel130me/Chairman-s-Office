// World engine stage: each company pays its people for every completed month, the
// way a finance team runs payroll without the Chairman pressing a button.
//
// It reuses runPayroll (lib/operations.mjs), so prorating, HR checks, ledger posting
// and payslips are identical to a manual run, and it is idempotent per company and
// month. Code only: no AI.

import {isWorkingDay,countryOf} from './important-dates.mjs';
import {sql} from '../backend/src/db.mjs';
import {runPayroll} from './operations.mjs';
import {assignTask} from './economy.mjs';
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

/** The role that reports on payroll, as a finance team would. */
const PAYROLL_REPORTER_TITLE = 'Group CFO';

/**
 * Asks the CFO to present a payroll report. It is an ordinary task, so he writes it
 * himself through the executive work stage and it reaches Mail like any report.
 * Idempotent per company and month; skipped quietly when there is no CFO.
 */
async function requestPayrollReport(userId, companyId, periodMonth, run) {
  const [cfo] = await sql(
    `SELECT c.id FROM contacts c JOIN employment_records e ON e.contact_id=c.id AND e.user_id=c.user_id AND e.status='active'
     WHERE c.user_id=$1 AND c.kind='internal' AND c.title=$2 LIMIT 1`,
    [userId, PAYROLL_REPORTER_TITLE]
  );
  if (!cfo) return;
  await assignTask({id: userId}, {
    taskType: 'financial-review', companyId, assigneeId: cfo.id, assignedBy: 'standing finance practice',
    title: 'Payroll report · ' + periodMonth,
    detail: 'Payroll for ' + periodMonth + ' has been paid: ' + run.employee_count + ' employees, USD ' + run.total
      + ' in total. Present a short payroll report to the Chairman: total cost, how it compares with revenue and cash, '
      + 'any changes since last month, and anything he should watch.',
    operationKey: 'payroll-report:' + companyId + ':' + periodMonth
  });
}

/** Runs any unpaid payroll for completed months. Returns how many runs were made. */
export async function processAutoPayroll(userId, now = new Date()) {
  // Banks and the finance team work on working days: no payroll on a weekend or public
  // holiday. A month's payroll goes out on the next working day instead (lib/important-dates.mjs).
  const [world] = await sql('SELECT region,timezone FROM worlds WHERE user_id=$1 LIMIT 1', [userId]);
  const today = new Intl.DateTimeFormat('en-CA', {timeZone: world?.timezone || 'UTC', year: 'numeric', month: '2-digit', day: '2-digit'}).format(now);
  if (world && !isWorkingDay(countryOf(world.region), today)) return 0;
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
    const due = duePayrollMonths(company.first_hired_at);
    for (const periodMonth of due) {
      if (paid.has(periodMonth)) continue;
      try {
        await runPayroll({id: userId}, {companyId: company.company_id, periodMonth});
        runs++;
      } catch (error) {
        // 409s are business states (an HR change pending, nobody payable): retry next pass.
        if (!(error instanceof EconomyError)) throw error;
      }
    }
    // Reports are requested separately, so one missed after a run is still requested
    // on a later pass; the task's operation key makes this a no-op once it exists.
    const paidRuns = await sql(
      'SELECT period_month,total,employee_count FROM payroll_runs WHERE user_id=$1 AND company_id=$2 AND period_month=ANY($3)',
      [userId, company.company_id, due]
    );
    for (const run of paidRuns) {
      await requestPayrollReport(userId, company.company_id, run.period_month, run).catch(error => {
        if (!(error instanceof EconomyError)) throw error;
      });
    }
  }
  return runs;
}
