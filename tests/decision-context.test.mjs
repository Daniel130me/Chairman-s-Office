import test from 'node:test';
import assert from 'node:assert/strict';
import {compactCharacterContext as compactDecisionContext} from '../lib/prompt-compaction.mjs';

test('decision prompts carry substance, not bookkeeping, and stay small', () => {
  const memory = {memory_type: 'observation', epistemic_status: 'confirmed', sensitivity: 'internal', content: 'The Chairman missed my briefing.', confidence: 0.9, importance: 7, occurred_at: '2026-12-28', source_character_name: 'Amara', source_character_kind: 'internal', access_scope: 'private'};
  const relationship = {name: 'Amara', title: 'Chief of Staff', relationship_label: 'colleague', trust: 60, respect: 70, loyalty: 55, tension: 20, familiarity: 40, contact_id: 'x', updated_at: 'y'};
  const external = {asOf: 'now', region: 'Lagos', rules: 'r', signals: Array.from({length: 13}, (_, i) => ({label: 'S' + i, value: 1, unit: '%', type: 't', source: 's', sourceUrl: 'https://example.com/' + 'x'.repeat(200), observedAt: 'a', fetchedAt: 'b', ageHours: 1, freshness: 'fresh'})), news: [{headline: 'H', publisher: 'P', publishedAt: 'a', retrievedAt: 'b', ageHours: 2, freshness: 'fresh', url: 'https://example.com/long'}]};
  const compact = compactDecisionContext({memories: Array(18).fill(memory), relationships: Array(12).fill(relationship)}, external);
  assert.equal(compact.memories.length, 10);
  assert.deepEqual(Object.keys(compact.memories[0]), ['content', 'occurred_at', 'epistemic_status', 'confidence', 'source_character_name', 'access_scope']);
  assert.equal(compact.relationships.length, 6);
  assert.equal(compact.external.signals.length, 6);
  assert.doesNotMatch(JSON.stringify(compact), /https:|fetchedAt|retrievedAt|sourceUrl/);
  assert.ok(JSON.stringify(compact).length < 4000);
});
