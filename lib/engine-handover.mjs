// Lets a running world engine hand over to a newer deploy by itself.
//
// A durable engine run is pinned to the deploy that started it, so new engine code
// only takes over when the newest deploy calls activateWorldEngine. After each round
// the running engine asks the production address (which always serves the newest
// deploy) to activate: if that deploy has a higher ENGINE_REVISION it claims the
// engine, and the old run stops at its next round; otherwise the call changes nothing.

/** Longest wait for the handover check; a slow answer must never hold up the engine. */
const HANDOVER_TIMEOUT_MS = 10_000;

/** The production address, from the app's own setting or Vercel's production URL. */
export function productionOrigin(env = process.env) {
  const configured = String(env.APP_ORIGIN || '').trim().replace(/\/+$/, '');
  if (/^https:\/\//.test(configured)) return configured;
  const vercel = String(env.VERCEL_PROJECT_PRODUCTION_URL || '').trim();
  return vercel ? 'https://' + vercel.replace(/\/+$/, '') : null;
}

/** Asks the newest deploy to take over if it is newer. Never throws. */
export async function requestEngineHandover(env = process.env) {
  const origin = productionOrigin(env), secret = env.CRON_SECRET || '';
  if (!origin || secret.length < 32) return {checked: false};
  try {
    const response = await fetch(origin + '/api/engine/start', {
      method: 'POST',
      headers: {Authorization: 'Bearer ' + secret},
      signal: AbortSignal.timeout(HANDOVER_TIMEOUT_MS)
    });
    return {checked: true, status: response.status};
  } catch (error) {
    console.warn('[Engine] handover check unavailable', error.name || 'Error');
    return {checked: false};
  }
}
