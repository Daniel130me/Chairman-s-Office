import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {reviewReport, reviewTextProblem} from '../lib/hr-review-report.mjs';
import {validateHRProposal} from '../lib/hr-world.mjs';

const evidence = {employee_name: 'Daniel Mercer', job_title: 'Group CFO', company_name: 'Node 71 Technology Limited', annual_salary: '350000.00',
  completed_tasks: 1, aging_tasks: 0, promotionEligible: false,
  performance: {periodDays: 180, dimensions: {reliability: {score: 66, trend: 'positive', evidenceCount: 8}, riskDiscipline: {score: null, trend: 'neutral', evidenceCount: 0}, judgment: {score: null}}}};

test('the routine review is a readable report, not JSON', () => {
  const text = reviewReport({evidence, review: {recommendation: 'develop', reason: 'Daniel is dependable.', development: 'Give him the liquidity plan.'}, reviewer: 'Grace Okafor'});
  assert.ok(!text.trim().startsWith('{'));
  assert.match(text, /^Performance review: Daniel Mercer, Group CFO, Node 71 Technology Limited\nReviewed by Grace Okafor · last 180 days/);
  assert.match(text, /Recommendation: Develop\nDaniel is dependable\./);
  assert.match(text, /- Salary: USD 350,000\.00 a year/);
  assert.match(text, /- Reliability: 66\/100, improving \(8 observations\)/);
  assert.match(text, /- Not yet assessed \(too little to go on\): risk discipline, judgment/);
  assert.match(text, /Promotion: not yet eligible\.$/);
  const src = readFileSync('lib/hr-world.mjs', 'utf8');
  assert.ok(src.includes("'employee-review',reviewReport({evidence:h.evidence,review:proposal,reviewer:actor.name})"));
});

test('system wording in a review is sent back for a rewrite', () => {
  assert.equal(reviewTextProblem('No promotion or rank eligibility flags are set, and the system indicates insufficient evidence.'), 'JARGON');
  assert.equal(reviewTextProblem('Daniel has only one finished task on record, so it is too early to judge.'), null);
  const raw = {recommendation: 'develop', reason: 'No flags are set.', development: 'More tasks.'};
  assert.equal(validateHRProposal('review', raw, evidence), null);
  assert.ok(validateHRProposal('review', {...raw, reason: 'Too early to judge Daniel.'}, evidence));
});
