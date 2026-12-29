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

/** How long to rest a provider after this failure, or 0 to keep using it. */
export function cooldownFor(status, code = '') {
  if ([401, 402, 403].includes(status) || ACCOUNT_CODES.test(String(code))) return ACCOUNT_COOLDOWN_MS;
  if (status === 429) return RATE_LIMIT_COOLDOWN_MS;
  return 0; // 413 (too large), 5xx and timeouts say nothing about the next request
}

/** Records a failed response. */
export function markProviderFailure(name, status, code = '', now = Date.now()) {
  const rest = cooldownFor(status, code);
  if (rest) downUntil.set(name, now + rest);
}

/** Records a success, so a recovered provider is trusted again at once. */
export function markProviderSuccess(name) {
  downUntil.delete(name);
}

/** The providers to try, in order: resting ones are skipped unless every one is resting. */
export function usableProviders(order, now = Date.now()) {
  const ready = order.filter(name => (downUntil.get(name) || 0) <= now);
  return ready.length ? ready : order;
}

// Fast providers with small free-tier rate limits, kept for conversations the Chairman
// is waiting on. Background work tries them last, so it cannot use up their
// per-minute allowance and leave a live reply with nothing. A deliberate,
// provider-specific choice: revisit when a paid provider leads the order.
export const LIVE_FIRST_PROVIDERS = Object.freeze(['groq']);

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
    return;
  }
  downUntil.delete(provider);
  for (const key of [...modelDownUntil.keys()]) if (key.startsWith(provider + '/')) modelDownUntil.delete(key);
}
