import test from 'node:test';
import assert from 'node:assert/strict';
import {compactPsychology} from '../lib/prompt-compaction.mjs';
import {largestParts} from '../lib/prompt-sizes.mjs';

test('the psychology profile loses only what the prompt already carries', () => {
  const full = {constitution: {traits: {caution: 60}, values: {duty: 80}}, currentAppraisal: {stress: 40}, pressures: [{kind: 'workload', count: 2, sourceIds: ['t1', 't2']}],
    socialInfluences: [{contactId: 'c1', trust: 60}],
    memoryContext: [{confidence: 1}], externalDataQuality: {news: 'available'}, foundationalTraits: {caution: 55},
    deliberationGuide: {professionalDuty: 'd', personalMotives: ['m'], competingValues: [{value: 'duty'}], resistanceToInfluence: 40, uncertaintyRule: 'u', moralConflictRule: 'c'}};
  const lean = compactPsychology(full);
  assert.deepEqual(lean, {constitution: full.constitution, currentAppraisal: full.currentAppraisal, pressures: [{kind: 'workload', count: 2}],
    deliberationGuide: {resistanceToInfluence: 40, uncertaintyRule: 'u', moralConflictRule: 'c'}});
  assert.equal(compactPsychology(null), null);
});

test('prompt size logs name the largest parts, biggest first', () => {
  assert.equal(largestParts({a: 'xx', b: 'xxxxx', c: null}, 2), 'b=5 a=2');
});

test('goal reviews read records in substance, keeping what the answer is checked against', async () => {
  const {compactAgendaRecords, AGENDA_OUTCOME_CHARS} = await import('../lib/prompt-compaction.mjs');
  const lean = compactAgendaRecords({
    memories: [{id: 'm1', content: 'c', confidence: 0.8, user_id: 'u', created_at: 'x'}],
    tasks: [{id: 't1', title: 'Review', status: 'completed', outcome: 'o'.repeat(2000), assignee_id: 'a'}],
    external: {asOf: 'now', news: [{headline: 'h', publisher: 'p', publishedAt: 'd', url: 'u', retrievedAt: 'r', freshness: 'fresh'}]}
  });
  assert.deepEqual(lean.memories, [{content: 'c', confidence: 0.8}]);
  assert.equal(lean.tasks[0].id, 't1');
  assert.equal(lean.tasks[0].outcome.length, AGENDA_OUTCOME_CHARS);
  assert.equal(lean.tasks[0].assignee_id, undefined);
  assert.deepEqual(lean.external.news, [{headline: 'h', publisher: 'p', publishedAt: 'd', freshness: 'fresh'}]);
});
