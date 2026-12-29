import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {randomBytes} from 'node:crypto';
import {encryptionKey, encryptSecret, decryptSecret, cleanKey, checkKeyWithProvider, saveProviderKey,
  ProviderKeyError, KEY_CHECKS, KEY_MIN_LENGTH} from '../lib/provider-keys.mjs';

const secret = randomBytes(32);
const fakeKey = 'gsk_' + 'a'.repeat(40) + 'WXYZ';

test('a key survives encryption and comes back exactly', () => {
  const sealed = encryptSecret(fakeKey, secret);
  assert.notEqual(sealed.ciphertext, fakeKey);
  assert.ok(!sealed.ciphertext.includes('WXYZ'));
  assert.equal(decryptSecret(sealed, secret), fakeKey);
});

test('the same key encrypts differently each time (fresh IV)', () => {
  assert.notEqual(encryptSecret(fakeKey, secret).ciphertext, encryptSecret(fakeKey, secret).ciphertext);
});

test('a tampered or wrongly keyed record is refused, not misread', () => {
  const sealed = encryptSecret(fakeKey, secret);
  const flipped = Buffer.from(sealed.ciphertext, 'base64');
  flipped[0] ^= 1;
  assert.throws(() => decryptSecret({...sealed, ciphertext: flipped.toString('base64')}, secret));
  assert.throws(() => decryptSecret(sealed, randomBytes(32)));
});

test('the encryption secret must be exactly 32 bytes, else saving is off', () => {
  assert.equal(encryptionKey(undefined), null);
  assert.equal(encryptionKey(randomBytes(16).toString('base64')), null);
  assert.equal(encryptionKey(secret.toString('base64')).length, 32);
});

test('pasted keys are trimmed and sanity-checked', () => {
  assert.deepEqual(cleanKey('  ' + fakeKey + '\n'), {key: fakeKey});
  assert.match(cleanKey('short').error, /too short/);
  assert.match(cleanKey('x'.repeat(600)).error, /too long/);
  assert.match(cleanKey('gsk_abc def ghi jkl mno').error, /spaces/);
  assert.match(cleanKey('').error, /too short/);
  assert.match(cleanKey(null).error, /too short/);
  assert.equal(cleanKey('k'.repeat(KEY_MIN_LENGTH)).key.length, KEY_MIN_LENGTH);
});

const reply = status => async () => ({ok: status >= 200 && status < 300, status});

test('the provider decides: accepted, rate-limited, rejected, unclear, unreachable', async () => {
  assert.equal(await checkKeyWithProvider('groq', fakeKey, reply(200)), true);
  // A rate limit still proves the key is real.
  assert.equal(await checkKeyWithProvider('groq', fakeKey, reply(429)), true);
  await assert.rejects(checkKeyWithProvider('groq', fakeKey, reply(401)), /did not accept/);
  await assert.rejects(checkKeyWithProvider('openai', fakeKey, reply(403)), /OpenAI did not accept/);
  await assert.rejects(checkKeyWithProvider('groq', fakeKey, reply(500)), e => e.status === 502 && /status 500/.test(e.message));
  await assert.rejects(checkKeyWithProvider('groq', fakeKey, async () => { throw new Error('offline'); }), /Could not reach Groq/);
  await assert.rejects(checkKeyWithProvider('nope', fakeKey, reply(200)), /Unknown provider/);
});

test('the key goes in the right header for each provider and to the right address', async () => {
  const seen = [];
  const spy = async (url, init) => { seen.push({url, headers: init.headers}); return {ok: true, status: 200}; };
  await checkKeyWithProvider('groq', fakeKey, spy);
  await checkKeyWithProvider('gemini', fakeKey, spy);
  assert.equal(seen[0].url, KEY_CHECKS.groq.url);
  assert.equal(seen[0].headers.Authorization, 'Bearer ' + fakeKey);
  assert.equal(seen[1].headers['x-goog-api-key'], fakeKey);
  assert.equal(seen[1].headers.Authorization, undefined);
});

test('saving refuses before any check or storage when the server has no secret', async () => {
  const before = process.env.PROVIDER_KEY_SECRET;
  delete process.env.PROVIDER_KEY_SECRET;
  let called = false;
  await assert.rejects(saveProviderKey('u', 'groq', fakeKey, {fetchImpl: async () => { called = true; return {ok: true}; }}),
    e => e instanceof ProviderKeyError && e.status === 503);
  assert.equal(called, false);
  if (before !== undefined) process.env.PROVIDER_KEY_SECRET = before;
});

test('saving an unknown provider or a malformed key never reaches the provider', async () => {
  const before = process.env.PROVIDER_KEY_SECRET;
  process.env.PROVIDER_KEY_SECRET = secret.toString('base64');
  let called = false;
  const spy = async () => { called = true; return {ok: true, status: 200}; };
  await assert.rejects(saveProviderKey('u', 'unknown', fakeKey, {fetchImpl: spy}), /Unknown provider/);
  await assert.rejects(saveProviderKey('u', 'groq', 'bad key', {fetchImpl: spy}), /too short|spaces/);
  assert.equal(called, false);
  if (before === undefined) delete process.env.PROVIDER_KEY_SECRET; else process.env.PROVIDER_KEY_SECRET = before;
});

test('a saved key replaces the server key, and keys never travel to the browser', () => {
  const ai = readFileSync('backend/src/ai.mjs', 'utf8');
  assert.match(ai, /saved\[name\]\?\.key\?\{\.\.\.own,key:saved\[name\]\.key/);
  assert.match(ai, /const saved=await savedProviderKeys\(aiUserId\(\)\);/);
  // Status carries whose key and its last four characters, never the key.
  const status = ai.slice(ai.indexOf('export async function aiStatus'), ai.indexOf('export function parseOutput'));
  assert.match(status, /savedKeyLast4/);
  assert.doesNotMatch(status, /key:c\.key|key:saved/);
  const routes = readFileSync('lib/routes.mjs', 'utf8');
  const keyRoute = routes.slice(routes.indexOf("id==='keys'"), routes.indexOf("route==='providers')return"));
  assert.match(keyRoute, /reply\(\{providers:await aiStatus\(user\.id\)\}\)/);
});

test('one active key per provider: no rotation between keys of the same provider', () => {
  const migrate = readFileSync('lib/migrate.mjs', 'utf8');
  assert.match(migrate, /CREATE TABLE IF NOT EXISTS ai_provider_keys\(.*PRIMARY KEY\(user_id,provider\)\)/);
});
