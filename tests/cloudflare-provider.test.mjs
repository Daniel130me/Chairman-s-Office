import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {orderForPurpose} from '../lib/provider-health.mjs';
import {urlFor, providerOrder} from '../backend/src/ai.mjs';
import {checkKeyWithProvider, saveProviderKey, KEY_CHECKS} from '../lib/provider-keys.mjs';
import {randomBytes} from 'node:crypto';

const saved = ['openai', 'freeai', 'groq', 'mistral', 'openrouter', 'gemini', 'cloudflare'];
const account = 'a'.repeat(32);

test('texts and emails try Cloudflare first, then Groq, then the rest in saved order', () => {
  assert.deepEqual(orderForPurpose(saved, {purpose: 'text'}), ['cloudflare', 'groq', 'openai', 'freeai', 'mistral', 'openrouter', 'gemini']);
});

test('meetings and calls try Groq first, Cloudflare when Groq is spent', () => {
  assert.deepEqual(orderForPurpose(saved, {purpose: 'conversation'}).slice(0, 3), ['groq', 'cloudflare', 'openai']);
});

test('background work never uses Cloudflare and puts Groq last', () => {
  const order = orderForPurpose(saved, {background: true});
  assert.ok(!order.includes('cloudflare'));
  assert.equal(order.at(-1), 'groq');
  // A text answered late is still the Chairman's text: Cloudflare stays first.
  assert.equal(orderForPurpose(saved, {purpose: 'text', background: true})[0], 'cloudflare');
});

test('a provider missing from the list is simply skipped, never invented', () => {
  assert.deepEqual(orderForPurpose(['freeai', 'openai'], {purpose: 'text'}), ['freeai', 'openai']);
});

test('the Cloudflare address needs a valid account ID', () => {
  assert.equal(urlFor('cloudflare', {accountId: account}), 'https://api.cloudflare.com/client/v4/accounts/' + account + '/ai/v1/chat/completions');
  assert.equal(urlFor('cloudflare', {accountId: 'not-an-id'}), null);
  assert.equal(urlFor('cloudflare', {accountId: account + '/../x'}), null);
  assert.equal(urlFor('cloudflare', {}), null);
  assert.equal(urlFor('groq'), 'https://api.groq.com/openai/v1/chat/completions');
});

test('every known provider stays usable even if the server order setting leaves it out', () => {
  const before = process.env.AI_ORDER;
  process.env.AI_ORDER = 'openai,freeai,groq';
  try {
    const order = providerOrder();
    assert.deepEqual(order.slice(0, 3), ['openai', 'freeai', 'groq']);
    assert.ok(order.includes('cloudflare'));
  } finally {
    if (before === undefined) delete process.env.AI_ORDER; else process.env.AI_ORDER = before;
  }
});

test('the Cloudflare token check uses the account and explains each refusal', async () => {
  let seen;
  const reply = status => async url => { seen = url; return {ok: status === 200, status}; };
  assert.equal(await checkKeyWithProvider('cloudflare', 'tok'.repeat(10), reply(200), account), true);
  assert.equal(seen, KEY_CHECKS.cloudflare.url(account));
  await assert.rejects(checkKeyWithProvider('cloudflare', 'tok'.repeat(10), reply(404), account), /does not recognise that account ID/);
  await assert.rejects(checkKeyWithProvider('cloudflare', 'tok'.repeat(10), reply(403), account), /needs the Workers AI permission/);
});

test('saving a Cloudflare token without a valid account ID never reaches Cloudflare', async () => {
  const before = process.env.PROVIDER_KEY_SECRET;
  process.env.PROVIDER_KEY_SECRET = randomBytes(32).toString('base64');
  let called = false;
  const spy = async () => { called = true; return {ok: true, status: 200}; };
  try {
    await assert.rejects(saveProviderKey('u', 'cloudflare', 'x'.repeat(40), {fetchImpl: spy}), /account ID too/);
    await assert.rejects(saveProviderKey('u', 'cloudflare', 'x'.repeat(40), {fetchImpl: spy, accountId: 'short'}), /account ID too/);
    assert.equal(called, false);
  } finally {
    if (before === undefined) delete process.env.PROVIDER_KEY_SECRET; else process.env.PROVIDER_KEY_SECRET = before;
  }
});

test('texts, late replies, meetings and calls are routed by purpose', () => {
  const world = readFileSync('backend/src/world.mjs', 'utf8');
  assert.match(world, /\{fallback:null,patient:true,purpose:'text'\}/);
  assert.match(world, /\{fallback:null,purpose:'text'\}/);
  assert.match(world, /prompt,\{fallback:null,purpose:'conversation'\}\);/);
  const ai = readFileSync('backend/src/ai.mjs', 'utf8');
  assert.match(ai, /orderForPurpose\(await effectiveOrder\(userId\),\{purpose:'conversation'\}\)/);
});

test('Settings asks for the Cloudflare account ID beside the token', () => {
  const ui = readFileSync('frontend/src/apps/settings/AiProviderSettings.jsx', 'utf8');
  assert.match(ui, /provider\.needsAccount && \(/);
  assert.match(ui, /body: provider\.needsAccount \? \{ key, accountId \} : \{ key \}/);
});

test('Cloudflare writes with its larger model, for the quality of the Chairman\'s texts', () => {
  assert.match(readFileSync('backend/src/ai.mjs', 'utf8'), /cloudflare:\{url:null,model:'@cf\/openai\/gpt-oss-120b'\}/);
});
