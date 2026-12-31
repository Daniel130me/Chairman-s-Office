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

test('resting providers are skipped, recover after the cool-down or a success; when all rest, only someone waiting tries them', () => {
  resetProviderHealth();
  const order = ['openai', 'groq', 'freeai'];
  const now = 1_000_000;
  markProviderFailure('openai', 429, 'credit_balance_exhausted', now);
  assert.deepEqual(usableProviders(order, now + 1000), ['groq', 'freeai']);
  assert.deepEqual(usableProviders(order, now + ACCOUNT_COOLDOWN_MS + 1), order);
  markProviderFailure('groq', 402, '', now);
  markProviderFailure('freeai', 402, '', now);
  assert.deepEqual(usableProviders(order, now + 1000), [], 'background work waits while every provider rests');
  assert.deepEqual(usableProviders(order, now + 1000, {lastResort: true}), order, 'someone waiting still gets them all tried');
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
  assert.match(ai, /const usable=usableProviders\(configured,Date\.now\(\),\{lastResort:!background\}\);/);
});

test('background work leaves the fast free provider for live replies', async () => {
  const {orderForScope} = await import('../lib/provider-health.mjs');
  assert.deepEqual(orderForScope(['groq', 'freeai', 'openai'], true), ['freeai', 'openai', 'groq']);
  assert.deepEqual(orderForScope(['groq', 'freeai', 'openai'], false), ['groq', 'freeai', 'openai']);
});

test('requests are ordered by purpose; text replies keep the patient time limits', async () => {
  const ai = readFileSync(new URL('../backend/src/ai.mjs', import.meta.url), 'utf8');
  assert.match(ai, /const order=purpose\?orderForPurpose\(usable,\{purpose,background\}\):patient\?patientOrder\(usable\):orderForPurpose\(usable,\{background\}\);/);
  assert.match(ai, /providerTimeoutMs\(name,patient\)/);
  const world = readFileSync(new URL('../backend/src/world.mjs', import.meta.url), 'utf8');
  assert.match(world, /\{fallback:null,patient:true,purpose:'text'\}/);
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
  assert.match(ai, /if\(name==='groq'\|\|name==='cloudflare'\)\{payload\.max_tokens=json\?2500:1500;if\(\/gpt-oss\/\.test\(payload\.model\)\)payload\.reasoning_effort='low';\}/);
});

test('Groq rotates through its free models when one is rate-limited', async () => {
  const {markModelLimited, usableModels, resetProviderHealth} = await import('../lib/provider-health.mjs');
  resetProviderHealth();
  const models = ['openai/gpt-oss-20b', 'openai/gpt-oss-120b', 'qwen/qwen3.8-27b'];
  const now = 5_000_000;
  markModelLimited('groq', 'openai/gpt-oss-20b', now);
  assert.deepEqual(usableModels('groq', models, now + 1000), ['openai/gpt-oss-120b', 'qwen/qwen3.8-27b', 'openai/gpt-oss-20b']);
  assert.deepEqual(usableModels('groq', models, now + 61_000), models);
  resetProviderHealth();
  const ai = readFileSync(new URL('../backend/src/ai.mjs', import.meta.url), 'utf8');
  assert.match(ai, /const GROQ_FREE_MODELS=Object\.freeze\(\['openai\/gpt-oss-20b','openai\/gpt-oss-120b','qwen\/qwen3\.8-27b'\]\);/);
  assert.match(ai, /if\(outcome!=='rate-limited'\)return outcome;/);
});

test('visible thinking is stripped from replies', async () => {
  const {stripThinking, completionText} = await import('../backend/src/ai.mjs');
  assert.equal(stripThinking('<think>plan the reply</think>On it.'), 'On it.');
  assert.equal(stripThinking('half a thought</think> Done.'), 'Done.');
  assert.equal(completionText({choices: [{message: {content: '<think>x</think>'}}]}), null);
});

test('a provider that keeps failing is rested longer each time, and one success forgives it', async () => {
  const {streakRest, markProviderFailure, markProviderStalled, markProviderSuccess, usableProviders, resetProviderHealth,
    STREAK_BASE_MS, STREAK_MAX_MS} = await import('../lib/provider-health.mjs');
  assert.equal(streakRest(1), 0);
  assert.equal(streakRest(2), 0);
  assert.equal(streakRest(3), STREAK_BASE_MS);
  assert.equal(streakRest(4), STREAK_BASE_MS * 2);
  assert.equal(streakRest(40), STREAK_MAX_MS);
  resetProviderHealth();
  const t = 1_000_000;
  // Two timeouts: still tried. The third: rested.
  markProviderStalled('freeai', t);
  markProviderStalled('freeai', t);
  assert.deepEqual(usableProviders(['freeai', 'groq'], t + 1), ['freeai', 'groq']);
  markProviderStalled('freeai', t);
  assert.deepEqual(usableProviders(['freeai', 'groq'], t + 1), ['groq']);
  assert.deepEqual(usableProviders(['freeai', 'groq'], t + STREAK_BASE_MS + 1), ['freeai', 'groq']);
  // Repeated rate limits escalate beyond the one-minute rest.
  for (let i = 0; i < 5; i++) markProviderFailure('gemini', 429, '', t);
  assert.deepEqual(usableProviders(['gemini', 'groq'], t + 5 * 60e3), ['groq']);
  // A success clears both the rest and the count.
  markProviderSuccess('gemini');
  markProviderStalled('gemini', t);
  assert.deepEqual(usableProviders(['gemini', 'groq'], t + 1), ['gemini', 'groq']);
  resetProviderHealth();
});

test('someone waiting on a reply still gets resting providers tried, last', async () => {
  const {markProviderFailure, usableProviders, resetProviderHealth} = await import('../lib/provider-health.mjs');
  resetProviderHealth();
  const t = 5_000_000;
  markProviderFailure('groq', 402, '', t);
  // Background work skips the resting provider...
  assert.deepEqual(usableProviders(['groq', 'freeai'], t + 1), ['freeai']);
  // ...a live reply tries it after the ready ones.
  assert.deepEqual(usableProviders(['groq', 'freeai'], t + 1, {lastResort: true}), ['freeai', 'groq']);
  resetProviderHealth();
});

test('only providers with a key are offered, so an unconfigured one cannot hide the rest', () => {
  const ai = readFileSync('backend/src/ai.mjs', 'utf8');
  assert.match(ai, /const configured=\(await effectiveOrder\(\)\)\.filter\(name=>\{const c=config\(name,saved\);return c\.key\?\.trim\(\)&&urlForOrNative\(name,c\);\}\);/);
  assert.match(ai, /usableProviders\(configured,Date\.now\(\),\{lastResort:!background\}\)/);
});

test('background work waits while every provider rests; someone waiting still gets them all tried', async () => {
  const {markProviderFailure, usableProviders, resetProviderHealth} = await import('../lib/provider-health.mjs');
  resetProviderHealth();
  const t = 9_000_000;
  markProviderFailure('groq', 402, '', t);
  markProviderFailure('freeai', 402, '', t);
  assert.deepEqual(usableProviders(['groq', 'freeai'], t + 1), []);
  assert.deepEqual(usableProviders(['groq', 'freeai'], t + 1, {lastResort: true}), ['groq', 'freeai']);
  resetProviderHealth();
});

test('a step waiting for AI capacity is logged as waiting, not as an error', () => {
  const engine = readFileSync('lib/world-engine.mjs', 'utf8');
  assert.match(engine, /if\(\/_UNAVAILABLE\$\/\.test\(code\)&&backgroundWaitingForCapacity\(\)\)\{code='AI_CAPACITY_WAIT';/);
  const ai = readFileSync('backend/src/ai.mjs', 'utf8');
  assert.match(ai, /if\(background&&!order\.length\)\{lastCapacityWaitAt=Date\.now\(\);/);
});

test('commercial steps label a missing AI answer so capacity waits are recognised', () => {
  const src = readFileSync('lib/commercial-world.mjs', 'utf8');
  assert.equal((src.match(/code:'AI_COMMERCIAL_UNAVAILABLE'/g) || []).length, 3);
});

test('a message is not abandoned while every provider is out: the try is given back', () => {
  const late = readFileSync('lib/late-replies.mjs', 'utf8');
  assert.ok(late.includes('else if (backgroundWaitingForCapacity())'));
  assert.ok(late.includes('reply_attempts=greatest(0,coalesce(reply_attempts,0)-1)'));
  const ai = readFileSync('backend/src/ai.mjs', 'utf8');
  // Providers tried and all now resting (limits hit) counts as waiting for capacity too.
  assert.ok(ai.includes('if(attempted&&!usableProviders(configured,Date.now()).length)lastCapacityWaitAt=Date.now();'));
});
