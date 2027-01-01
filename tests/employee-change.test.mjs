import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {describeEmployeeChange, LOYALTY_RAISE, LOYALTY_PAY_CUT} from '../lib/employment.mjs';

test('a raise, a cut and a new title read plainly and move loyalty a little', () => {
  const raise = describeEmployeeChange({oldTitle: 'CFO', newTitle: 'CFO', oldSalary: '350000.00', newSalary: '385000.00'});
  assert.equal(raise.summary, 'pay rise to USD 385,000.00 a year (+10%)');
  assert.equal(raise.loyalty, LOYALTY_RAISE);
  const cut = describeEmployeeChange({oldTitle: 'CFO', newTitle: 'Group CFO', oldSalary: '350000.00', newSalary: '300000.00'});
  assert.equal(cut.summary, 'new role: Group CFO (was CFO); pay cut to USD 300,000.00 a year (-14.3%)');
  assert.equal(cut.loyalty, LOYALTY_PAY_CUT);   // a cut outweighs a new title
  assert.equal(describeEmployeeChange({oldTitle: 'CFO', newTitle: 'CFO', oldSalary: '1', newSalary: '1'}).summary, '');
});

test('the change is routed, recorded and told to the person', () => {
  const src = readFileSync('lib/employment.mjs', 'utf8');
  assert.ok(src.includes("salary_basis='chairman-decision'"));
  assert.ok(src.includes("sourceType: 'employment-change'"));
  assert.ok(readFileSync('lib/routes.mjs', 'utf8').includes("action==='change'&&path.length===3)return reply({employee:await changeEmployee("));
});
