import test from 'node:test';
import assert from 'node:assert/strict';
import {compactPsychology} from '../lib/prompt-compaction.mjs';
import {largestParts} from '../lib/prompt-sizes.mjs';

test('the psychology profile loses only what the prompt already carries', () => {
  const full = {constitution: {traits: {caution: 60}, values: {duty: 80}}, currentAppraisal: {stress: 40}, pressures: ['x'],
    memoryContext: [{confidence: 1}], externalDataQuality: {news: 'available'}, foundationalTraits: {caution: 55},
    deliberationGuide: {professionalDuty: 'd', personalMotives: ['m'], competingValues: [{value: 'duty'}], resistanceToInfluence: 40, uncertaintyRule: 'u', moralConflictRule: 'c'}};
  const lean = compactPsychology(full);
  assert.deepEqual(lean, {constitution: full.constitution, currentAppraisal: full.currentAppraisal, pressures: ['x'],
    deliberationGuide: {resistanceToInfluence: 40, uncertaintyRule: 'u', moralConflictRule: 'c'}});
  assert.equal(compactPsychology(null), null);
});

test('prompt size logs name the largest parts, biggest first', () => {
  assert.equal(largestParts({a: 'xx', b: 'xxxxx', c: null}, 2), 'b=5 a=2');
});
