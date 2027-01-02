// Catches promises of later work in a reply when no action was queued to do it.
//
// Seen in real replies: "I'll pull the latest market intel and get back to you shortly"
// (Tunde), "I'll lock in Thursday… and send the invite right away" (Amara). Nothing was
// queued, so nothing ever happened. The reply rules already forbid this; models still do
// it. A reply with such a promise is written once more, asked to answer now or say plainly
// what is not yet known. A rewrite that still promises is kept (a soft check), since a
// reply is better than none. Pure helpers, so tested.

import {runReplyChecks} from './reply-checks.mjs';

const PROMISES = [
  /\bI(?:['’]ll| will)\s+(?:get back to you|get in touch|circle back|follow up|reach out|pull|look into|dig into|find out|check on|check with|speak (?:to|with)|talk to|call|ring|contact|ask|lock (?:it|this|that) in|send (?:it|you|the|over)|share|prepare|draft|update you|let you know|come back to you|revert)\b/i,
  /\b(?:get back to you|follow up|revert)\s+(?:shortly|soon|later|tomorrow|by)\b/i,
  /\bwill (?:send|share|forward|circulate)\b[^.?!]{0,40}\b(?:shortly|soon|right away|later today)\b/i
];

/** True when a reply promises later work. */
export function promisesLaterWork(text) {
  return PROMISES.some(pattern => pattern.test(String(text || '')));
}

/** The note added when the reply is written again. */
export const PROMISE_RETRY_NOTE =
  ' Your previous attempt was rejected: it promised to do something later (follow up, send, check, get back), ' +
  'but nothing has been set up to do that work. Answer now with what you already know, or say plainly what you ' +
  'do not know yet and what the Chairman could ask for. Do not promise to come back.';

/** The promise check, for lib/reply-checks.mjs (soft). Leave it out when an action really was queued. */
export const promiseCheck = {name: 'promise', problem: text => (promisesLaterWork(text) ? PROMISE_RETRY_NOTE : null)};

/**
 * Generates a reply, once more if it promises later work. enabled=false (an action really
 * was queued) skips the check.
 * @param {(note:string)=>Promise<string|null>} generate
 */
export function withPromiseCheck(generate, {enabled = true} = {}) {
  return runReplyChecks(generate, enabled ? [promiseCheck] : []);
}
