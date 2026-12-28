import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {cooldownFor, markProviderFailure, markProviderSuccess, usableProviders, resetProviderHealth, ACCOUNT_COOLDOWN_MS, RATE_LIMIT_COOLDOWN_MS} from '../lib/provider-health.mjs';

test('out-of-credit providers rest long, rate limits briefly, size errors not at all', () => {
  assert.equal(cooldownFor(429, 'credit_balance_exhausted'), ACCOUNT_COOLDOWN_MS);
  assert.equal(cooldownFor(429, 'insufficient_quota'), ACCOUNT_COOLDOWN_MS);
  assert.equal(cooldownFor(402), ACCOUNT_COOLDOWN_MS);
  assert.equal(cooldownFor(401), ACCOUNT_COOLDOWN_MS);
  assert.equal(cooldownFor(429, 'rate_limit_exceeded'), RATE_LIMIT_COOLDOWN_MS);
  assert.equal(cooldownFor(413), 0);
  assert.equal(cooldownFor(500), 0);
});

test('resting providers are skipped, recover after the cool-down or a success, and never all at once', () => {
  resetProviderHealth();
  const order = ['openai', 'groq', 'freeai'];
  const now = 1_000_000;
  markProviderFailure('openai', 429, 'credit_balance_exhausted', now);
  assert.deepEqual(usableProviders(order, now + 1000), ['groq', 'freeai']);
  assert.deepEqual(usableProviders(order, now + ACCOUNT_COOLDOWN_MS + 1), order);
  markProviderFailure('groq', 402, '', now);
  markProviderFailure('freeai', 402, '', now);
  assert.deepEqual(usableProviders(order, now + 1000), order, 'if every provider rests, all are still tried');
  resetProviderHealth();
  markProviderFailure('openai', 402, '', now);
  markProviderSuccess('openai');
  assert.deepEqual(usableProviders(order, now + 1000), order);
  resetProviderHealth();
});

test('the daily limit counts answered calls, not failed attempts', () => {
  const budget = readFileSync(new URL('../lib/autonomous-ai-budget.mjs', import.meta.url), 'utf8');
  assert.equal((budget.match(/coalesce\(sum\(successes\),0\)::int n FROM autonomous_ai_usage/g) || []).length, 2);
  assert.doesNotMatch(budget, /sum\(attempts\)/);
  const ai = readFileSync(new URL('../backend/src/ai.mjs', import.meta.url), 'utf8');
  assert.match(ai, /const usable=usableProviders\(await effectiveOrder\(\)\);/);
});

test('background work leaves the fast free provider for live replies', async () => {
  const {orderForScope} = await import('../lib/provider-health.mjs');
  assert.deepEqual(orderForScope(['groq', 'freeai', 'openai'], true), ['freeai', 'openai', 'groq']);
  assert.deepEqual(orderForScope(['groq', 'freeai', 'openai'], false), ['groq', 'freeai', 'openai']);
});

test('text replies try the patient free gateway first; calls keep the fast order', async () => {
  const ai = readFileSync(new URL('../backend/src/ai.mjs', import.meta.url), 'utf8');
  assert.match(ai, /const order=patient\?patientOrder\(usable\):orderForScope\(usable,aiInBackground\(\)\);/);
  assert.match(ai, /providerTimeoutMs\(name,patient\)/);
  const world = readFileSync(new URL('../backend/src/world.mjs', import.meta.url), 'utf8');
  assert.match(world, /\{fallback:null,patient:true\}/);
});

test('reply text is read from every OpenAI-compatible shape', async () => {
  const {completionText} = await import('../backend/src/ai.mjs');
  assert.equal(completionText({choices: [{message: {content: 'Hi'}}]}), 'Hi');
  assert.equal(completionText({choices: [{message: {content: [{type: 'text', text: 'Hel'}, {type: 'text', text: 'lo'}]}}]}), 'Hello');
  assert.equal(completionText({choices: [{text: 'Legacy'}]}), 'Legacy');
  assert.equal(completionText({choices: [{message: {content: null}, finish_reason: 'length'}]}), null);
  assert.equal(completionText({}), null);
});

test('thinking models get room to answer instead of stopping at the token cap', () => {
  const ai = readFileSync(new URL('../backend/src/ai.mjs', import.meta.url), 'utf8');
  assert.match(ai, /const THINKING_MAX_TOKENS=Object\.freeze\(\{text:4000,json:6000\}\);/);
  assert.match(ai, /if\(name==='freeai'\)payload\.max_tokens=json\?THINKING_MAX_TOKENS\.json:THINKING_MAX_TOKENS\.text;/);
  assert.match(ai, /payload\.reasoning_effort='low';payload\.max_tokens=json\?2500:1500;/);
});
