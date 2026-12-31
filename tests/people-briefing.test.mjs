import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {peopleSummary, PEOPLE_ROLES} from '../lib/people-briefing.mjs';

test('HR knows the headcount, the last payroll and when the next one runs', () => {
  const staff = Array.from({length: 9}, (_, i) => ({name: 'Person ' + i, job_title: 'Role', company: 'Node 71 Technology Limited', annual_salary: 34074.07}));
  const s = peopleSummary({staff, lastRun: {period_month: '2026-11', employee_count: 9, total: 25555.55, paid_at: '2026-12-28T13:38:19Z'},
    changes: [{name: 'Person 0', status: 'active', at: '2026-12-20T09:00:00Z'}], country: 'NG'}, new Date('2026-12-31T14:00:00Z'));
  assert.equal(s.headcount, 9);
  assert.deepEqual(s.last_payroll, {month: 'November 2026', people: 9, total: s.last_payroll.total, paid_on: '2026-12-28'});
  assert.equal(s.last_payroll.total, 'USD 25,555.55');
  assert.equal(s.yearly_salaries, 'USD 306,666.63');
  assert.equal(s.full_month_payroll, 'USD 25,555.55');   // 306,666.63 / 12
  // 1 Jan is a public holiday and 2-3 Jan a weekend: paid Monday 4 January.
  assert.deepEqual(s.next_payroll, {month: 'December 2026', paid_on: '2027-01-04'});
  assert.deepEqual(s.recent_changes, [{name: 'Person 0', change: 'hired', on: '2026-12-20'}]);
  assert.equal(peopleSummary({}, new Date('2026-12-31T14:00:00Z')).last_payroll, null);
});

test('HR, the COO and the Chief of Staff get it; others do not', () => {
  for (const t of ['Group Human Resources Director', 'Chief Operating Officer', 'Chief of Staff']) assert.ok(PEOPLE_ROLES.test(t), t);
  for (const t of ['Group CFO', 'Chief Security Officer', 'General Counsel']) assert.ok(!PEOPLE_ROLES.test(t), t);
  const world = readFileSync('backend/src/world.mjs', 'utf8');
  assert.ok(world.includes("people?'Staff and payroll (authoritative records, exact): '"));
});
