// AI provider keys the Chairman pastes into Settings.
//
// One key per provider. A saved key replaces the server's key for that provider;
// removing it falls back to the server's key. Keys are encrypted at rest with
// AES-256-GCM under PROVIDER_KEY_SECRET (32 random bytes, base64, server-only), are
// checked with the provider before they are saved, and are never returned to the
// browser: only the last four characters are shown.
//
// One active key per provider is deliberate. Groq's terms forbid spreading usage
// across several accounts to get past their limits, so there is no rotation between
// keys of the same provider. Falling back between different providers is normal.
import {createCipheriv, createDecipheriv, randomBytes} from 'node:crypto';
import {sql} from '../backend/src/db.mjs';
import {resetProviderHealth} from './provider-health.mjs';

/** Where a key can be checked without spending tokens. 401/403 means a bad key. */
export const KEY_CHECKS = Object.freeze({
  groq: {url: 'https://api.groq.com/openai/v1/models', label: 'Groq'},
  openai: {url: 'https://api.openai.com/v1/models', label: 'OpenAI'},
  mistral: {url: 'https://api.mistral.ai/v1/models', label: 'Mistral'},
  openrouter: {url: 'https://openrouter.ai/api/v1/key', label: 'OpenRouter'},
  freeai: {url: 'https://www.freeai.com/api/v1/models', label: 'FreeAI'},
  zai: {url: 'https://api.z.ai/api/paas/v4/models', label: 'Z.ai'},
  gemini: {url: 'https://generativelanguage.googleapis.com/v1beta/models', label: 'Gemini', header: 'x-goog-api-key'},
  // Listing the account's AI models proves both the account and the token's Workers AI
  // permission in one free request.
  cloudflare: {url: accountId => 'https://api.cloudflare.com/client/v4/accounts/' + accountId + '/ai/models/search?per_page=1', label: 'Cloudflare', needsAccount: true}
});
/** A Cloudflare account ID: 32 hexadecimal characters, shown on the account's dashboard. */
export const ACCOUNT_ID_PATTERN = /^[0-9a-f]{32}$/i;
export const KEY_MIN_LENGTH = 16, KEY_MAX_LENGTH = 512;
/** How long a server instance reuses saved keys before reading them again. */
export const KEY_CACHE_MS = 60_000;
const KEY_CHECK_TIMEOUT_MS = 10_000;
const ALGORITHM = 'aes-256-gcm', IV_BYTES = 12;

export class ProviderKeyError extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}

/** The 32-byte encryption key, or null when the server has not been given one. */
export function encryptionKey(secret = process.env.PROVIDER_KEY_SECRET) {
  if (!secret) return null;
  const key = Buffer.from(secret, 'base64');
  return key.length === 32 ? key : null;
}

export function encryptSecret(plain, key) {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(ALGORITHM, key, iv);
  const data = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return {ciphertext: data.toString('base64'), iv: iv.toString('base64'), tag: cipher.getAuthTag().toString('base64')};
}

export function decryptSecret({ciphertext, iv, tag}, key) {
  const decipher = createDecipheriv(ALGORITHM, key, Buffer.from(iv, 'base64'));
  decipher.setAuthTag(Buffer.from(tag, 'base64'));
  return Buffer.concat([decipher.update(Buffer.from(ciphertext, 'base64')), decipher.final()]).toString('utf8');
}

/** A pasted key, trimmed, or a reason it cannot be one. Printable characters only, no spaces. */
export function cleanKey(raw) {
  const key = String(raw ?? '').trim();
  if (key.length < KEY_MIN_LENGTH) return {error: 'That key looks too short. Paste the whole key.'};
  if (key.length > KEY_MAX_LENGTH) return {error: 'That key is too long to be a provider key.'};
  if (!/^[\x21-\x7e]+$/.test(key)) return {error: 'That key has spaces or unusual characters in it. Paste just the key.'};
  return {key};
}

/**
 * Asks the provider whether it accepts the key. A rate limit still means the key is
 * real. Any answer other than yes or no is reported, not guessed at.
 */
export async function checkKeyWithProvider(provider, key, fetchImpl = fetch, accountId = null) {
  const check = KEY_CHECKS[provider];
  if (!check) throw new ProviderKeyError('Unknown provider.');
  const headers = check.header ? {[check.header]: key} : {Authorization: 'Bearer ' + key};
  const url = typeof check.url === 'function' ? check.url(accountId) : check.url;
  let response;
  try {
    response = await fetchImpl(url, {headers, signal: AbortSignal.timeout(KEY_CHECK_TIMEOUT_MS)});
  } catch {
    throw new ProviderKeyError('Could not reach ' + check.label + ' to check the key. Try again in a moment.', 502);
  }
  if (response.ok || response.status === 429) return true;
  if (check.needsAccount && response.status === 404) throw new ProviderKeyError('Cloudflare does not recognise that account ID.');
  if (check.needsAccount && [400, 401, 403].includes(response.status)) throw new ProviderKeyError('Cloudflare did not accept this token for that account. It needs the Workers AI permission.');
  if ([400, 401, 403].includes(response.status)) throw new ProviderKeyError(check.label + ' did not accept this key.');
  throw new ProviderKeyError(check.label + ' could not check the key right now (status ' + response.status + '). Try again shortly.', 502);
}

const cache = new Map();

/** Saved keys for a user, decrypted, as {provider: {key, last4}}. Empty when none or not set up. */
export async function savedProviderKeys(userId) {
  if (!userId) return {};
  const hit = cache.get(userId);
  if (hit && Date.now() - hit.at < KEY_CACHE_MS) return hit.keys;
  const secret = encryptionKey();
  const keys = {};
  if (secret) {
    const rows = await sql('SELECT provider,ciphertext,iv,tag,last4,account_id FROM ai_provider_keys WHERE user_id=$1', [userId]);
    for (const row of rows) {
      // A row the current secret cannot open (the secret was changed) is skipped,
      // so the server's key is used instead of failing every request.
      try { keys[row.provider] = {key: decryptSecret(row, secret), last4: row.last4, accountId: row.account_id || null}; }
      catch { console.warn('Saved provider key unreadable', row.provider); }
    }
  }
  cache.set(userId, {at: Date.now(), keys});
  return keys;
}

/** Which providers have a saved key, with the last four characters only. */
export async function savedKeySummary(userId) {
  const rows = await sql('SELECT provider,last4,updated_at,account_id FROM ai_provider_keys WHERE user_id=$1', [userId]);
  // The account ID is an identifier, not a secret; only its last four are shown anyway.
  return Object.fromEntries(rows.map(r => [r.provider, {last4: r.last4, savedAt: r.updated_at, accountLast4: r.account_id ? r.account_id.slice(-4) : null}]));
}

export async function saveProviderKey(userId, provider, raw, {fetchImpl, accountId: rawAccountId = null} = {}) {
  if (!Object.hasOwn(KEY_CHECKS, provider)) throw new ProviderKeyError('Unknown provider.');
  const secret = encryptionKey();
  if (!secret) throw new ProviderKeyError('Saving keys is not switched on for this app yet.', 503);
  const {key, error} = cleanKey(raw);
  if (error) throw new ProviderKeyError(error);
  const accountId = KEY_CHECKS[provider].needsAccount ? String(rawAccountId ?? '').trim() : null;
  if (KEY_CHECKS[provider].needsAccount && !ACCOUNT_ID_PATTERN.test(accountId))
    throw new ProviderKeyError('Paste your Cloudflare account ID too: 32 letters and numbers, shown on your Cloudflare dashboard.');
  await checkKeyWithProvider(provider, key, fetchImpl, accountId);
  const sealed = encryptSecret(key, secret);
  await sql(`INSERT INTO ai_provider_keys(user_id,provider,ciphertext,iv,tag,last4,account_id) VALUES($1,$2,$3,$4,$5,$6,$7)
    ON CONFLICT(user_id,provider) DO UPDATE SET ciphertext=excluded.ciphertext,iv=excluded.iv,tag=excluded.tag,last4=excluded.last4,
      account_id=excluded.account_id,updated_at=now()`,
  [userId, provider, sealed.ciphertext, sealed.iv, sealed.tag, key.slice(-4), accountId]);
  cache.delete(userId);
  resetProviderHealth(provider);
  return {provider, last4: key.slice(-4)};
}

export async function removeProviderKey(userId, provider) {
  if (!Object.hasOwn(KEY_CHECKS, provider)) throw new ProviderKeyError('Unknown provider.');
  await sql('DELETE FROM ai_provider_keys WHERE user_id=$1 AND provider=$2', [userId, provider]);
  cache.delete(userId);
  resetProviderHealth(provider);
}

/** Test hook: forget cached keys. */
export function clearProviderKeyCache() { cache.clear(); }
