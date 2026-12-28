// Turns voice-client failures into two kinds of text:
//   - userMessage / callScreenStatus(): what the player sees. Worded like a real phone,
//     never naming the voice provider, credentials or other machinery, so the call
//     never gives away how it works.
//   - summary / cause: technical diagnostics for logs and Engine Diagnostics,
//     with credentials and URLs redacted.

const DIAGNOSTIC_DETAIL_LIMIT = 180;
const DIAGNOSTIC_FIELD_LIMIT = 80;
const SUMMARY_LIMIT = 240;

/** Collapses whitespace, redacts credentials and URLs, and bounds the length. */
const clean = (value, max = DIAGNOSTIC_DETAIL_LIMIT) => String(value ?? '')
  .replace(/\s+/g, ' ')
  .trim()
  .replace(/bearer\s+[a-z0-9._-]+/ig, 'Bearer [redacted]')
  .replace(/\b(?:api[_ -]?key|token|authorization)\s*[:=]\s*\S+/ig, 'credential=[redacted]')
  .replace(/https?:\/\/\S+/ig, '[URL]')
  .slice(0, max);

// What the call screen says while a call connects: the words a phone uses.
const MICROPHONE_STAGES = new Set(['microphone-preflight', 'mobile-permissions']);

/** Call-screen status line for a connection stage, as a phone would show it. */
export function callScreenStatus(stage) {
  const key = String(stage || '').toLowerCase();
  if (key === 'connected') return 'Connected';
  if (MICROPHONE_STAGES.has(key)) return 'Waiting for microphone…';
  if (key === 'daily-call-join' || key === 'daily-call-object-creation') return 'Connecting…';
  return 'Calling…';
}

// Player-facing failure messages, checked in this order (first match wins).
const PLAYER_MESSAGES = Object.freeze({
  microphone: 'Microphone access is blocked. Allow the microphone for Chairman’s Office in your browser or phone settings, then answer the call again.',
  network: 'Call failed. Check your connection and try again.',
  recoverable: 'The line crackled for a moment. The call is still connected.',
  // Account, credential and configuration problems are the operator's to fix; the
  // player only learns that the line is down. The real cause stays in `summary`.
  unavailable: 'Call failed. The line is unavailable right now. Try again shortly.',
  generic: 'Call failed. Please try again.'
});

const FAILURE_PATTERNS = Object.freeze({
  microphone: /microphone|notallowederror|permissiondeniederror|customer-did-not-give-microphone-permission/,
  configuration: /assistant-not-found|error-get-assistant|assistant-not-valid|configuration/,
  credentials: /unauthorized|invalid.*(public )?key|error-get-org|\b401\b/,
  account: /insufficient-credits|subscription-frozen|wallet-does-not-exist|concurrency-limit/,
  network: /network|transport|websocket|failed to fetch|daily-call-join|connection-timeout/,
  recoverable: /audio-processing-setup-error|local-audio-level-observer-error|audio-level-observer/
});

/**
 * Classifies a voice-client error event.
 * `cause` is a stable machine-readable category for logs and tests;
 * `userMessage` is safe to show the player.
 */
export function describeVapiFailure(event = {}) {
  const nested = event?.error;
  const detail = clean(typeof nested === 'string' ? nested : nested?.message || nested?.error || event?.message || event?.description || '');
  const type = clean(event?.type || nested?.type || nested?.code || nested?.name || 'voice-error', DIAGNOSTIC_FIELD_LIMIT);
  const stage = clean(event?.stage || nested?.stage || event?.context?.stage || '', DIAGNOSTIC_FIELD_LIMIT);
  const combined = (type + ' ' + stage + ' ' + detail).toLowerCase();
  const recoverable = FAILURE_PATTERNS.recoverable.test(combined);

  let cause = 'unknown';
  if (FAILURE_PATTERNS.microphone.test(combined)) cause = 'microphone';
  else if (FAILURE_PATTERNS.configuration.test(combined)) cause = 'configuration';
  else if (FAILURE_PATTERNS.credentials.test(combined)) cause = 'credentials';
  else if (FAILURE_PATTERNS.account.test(combined)) cause = 'account';
  else if (FAILURE_PATTERNS.network.test(combined)) cause = 'network';
  else if (recoverable) cause = 'recoverable';

  const userMessage = cause === 'microphone' ? PLAYER_MESSAGES.microphone
    : cause === 'network' ? PLAYER_MESSAGES.network
    : cause === 'recoverable' ? PLAYER_MESSAGES.recoverable
    : cause === 'unknown' ? PLAYER_MESSAGES.generic
    : PLAYER_MESSAGES.unavailable;

  const summary = [cause, stage || 'connection', type, detail].filter(Boolean).join(' — ').slice(0, SUMMARY_LIMIT);
  return {type, stage, detail, cause, userMessage, summary, recoverable};
}

/** Shown when the voice client warns mid-call but the call is still up. */
export const MID_CALL_WARNING_MESSAGE = 'The line is breaking up. If the audio stops, hang up and call back.';
