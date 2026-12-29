// Skips AI providers that have just said they cannot serve (no credit, bad key,
// rate limited), so requests stop wasting time and attempts on them. A circuit
// breaker kept in memory per server instance: each instance learns from its own
// failures, and a provider is tried again once its cool-down ends.

/** Out of credit, billing or a rejected key: nothing will change for a while. */
export const ACCOUNT_COOLDOWN_MS = 15 * 60e3;
/** Rate limited: usually clears within a minute. */
export const RATE_LIMIT_COOLDOWN_MS = 60e3;

const ACCOUNT_CODES = /insufficient_quota|credit|billing|exhausted|payment|quota/i;
const downUntil = new Map();

// Repeated failures. A provider that keeps failing (a daily quota used up, a gateway
// that keeps timing out) is rested for longer each time, so replies stop waiting on it:
// from the third failure in a row, 2 minutes, doubling, at most 30. One success resets it.
export const STREAK_THRESHOLD = 3;
export const STREAK_BASE_MS = 2 * 60e3;
export const STREAK_MAX_MS = 30 * 60e3;
const failureStreak = new Map();

/** The rest owed after this many failures in a row. Pure. */
export function streakRest(failures) {
  if (failures < STREAK_THRESHOLD) return 0;
  return Math.min(STREAK_BASE_MS * 2 ** (failures - STREAK_THRESHOLD), STREAK_MAX_MS);
}

function restAfterFailure(name, rest, now) {
  const failures = (failureStreak.get(name) || 0) + 1;
  failureStreak.set(name, failures);
  const total = Math.max(rest, streakRest(failures));
  if (total) downUntil.set(name, Math.max(downUntil.get(name) || 0, now + total));
}

/** How long to rest a provider after this failure, or 0 to keep using it. */
export function cooldownFor(status, code = '') {
  if ([401, 402, 403].includes(status) || ACCOUNT_CODES.test(String(code))) return ACCOUNT_COOLDOWN_MS;
  if (status === 429) return RATE_LIMIT_COOLDOWN_MS;
  return 0; // 413 (too large), 5xx and timeouts say nothing about the next request
}

/** Records a failed response. */
export function markProviderFailure(name, status, code = '', now = Date.now()) {
  restAfterFailure(name, cooldownFor(status, code), now);
}

/**
 * Records a request that never got an answer (timed out, connection dropped). One alone
 * says little; several in a row mean the provider is struggling, and it is rested.
 * Unusable output is not counted: that is about the prompt, not the provider.
 */
export function markProviderStalled(name, now = Date.now()) {
  restAfterFailure(name, 0, now);
}

/** Records a success, so a recovered provider is trusted again at once. */
export function markProviderSuccess(name) {
  downUntil.delete(name);
  failureStreak.delete(name);
}

/**
 * The providers to try, in order. Resting ones are skipped for background work, which
 * waits while every one rests. When someone is waiting on the answer (lastResort),
 * resting ones are still tried, after the ready ones.
 */
export function usableProviders(order, now = Date.now(), {lastResort = false} = {}) {
  const ready = order.filter(name => (downUntil.get(name) || 0) <= now);
  // Someone waiting: ready providers first, then the resting ones, so a reply is never
  // given up untried.
  if (lastResort) return [...ready, ...order.filter(name => !ready.includes(name))];
  // Background work waits while every provider rests: retrying them all each tick only
  // piles up failures. Rests are short (at most STREAK_MAX_MS), so it resumes soon.
  return ready;
}

// Fast providers with small free-tier rate limits, kept for conversations the Chairman
// is waiting on. Background work tries them last, so it cannot use up their
// per-minute allowance and leave a live reply with nothing. A deliberate,
// provider-specific choice: revisit when a paid provider leads the order.
export const LIVE_FIRST_PROVIDERS = Object.freeze(['groq']);

// Which provider goes first, by what the request is for:
//  - text: the Chairman's texts and emails. Cloudflare first (a free daily allowance and
//    fast enough for messaging), then Groq.
//  - conversation: meetings and calls, where speed matters most. Groq first, then
//    Cloudflare when Groq's quota is spent.
//  - background (no purpose): Cloudflare is left out, so its free daily allowance is
//    kept for the Chairman's own messages; Groq goes last.
// Other providers keep their saved order after these.
export const PURPOSE_FIRST = Object.freeze({text: ['cloudflare', 'groq'], conversation: ['groq', 'cloudflare']});
export const RESERVED_FOR_CHAIRMAN = Object.freeze(['cloudflare']);

export function orderForPurpose(order, {purpose = null, background = false} = {}) {
  const first = PURPOSE_FIRST[purpose];
  if (first) return [...first.filter(n => order.includes(n)), ...order.filter(n => !first.includes(n))];
  const kept = background ? order.filter(n => !RESERVED_FOR_CHAIRMAN.includes(n)) : order;
  return orderForScope(kept, background);
}

/** Background work tries the live-first providers last; live requests keep the order. */
export function orderForScope(order, background) {
  if (!background) return order;
  return [...order.filter(n => !LIVE_FIRST_PROVIDERS.includes(n)), ...order.filter(n => LIVE_FIRST_PROVIDERS.includes(n))];
}

// Per-model rest for providers whose free limits apply to each model separately.
const modelDownUntil = new Map();
/** Rests one model of a provider after a rate limit. */
export function markModelLimited(provider, model, now = Date.now()) {
  modelDownUntil.set(provider + '/' + model, now + RATE_LIMIT_COOLDOWN_MS);
}
/** The provider's models to try, resting ones last (never none). */
export function usableModels(provider, models, now = Date.now()) {
  const ready = models.filter(m => (modelDownUntil.get(provider + '/' + m) || 0) <= now);
  return [...ready, ...models.filter(m => !ready.includes(m))];
}

/** For tests. */
/**
 * Clears rest periods. With a provider name, only that provider's (used when the
 * Chairman saves a new key for it: the old key's limits say nothing about the new one).
 */
export function resetProviderHealth(provider) {
  if (!provider) {
    downUntil.clear();
    modelDownUntil.clear();
    failureStreak.clear();
    return;
  }
  downUntil.delete(provider);
  failureStreak.delete(provider);
  for (const key of [...modelDownUntil.keys()]) if (key.startsWith(provider + '/')) modelDownUntil.delete(key);
}
