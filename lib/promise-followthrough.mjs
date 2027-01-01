// A promise in a reply becomes real work.
//
// The promise check (lib/promise-check.mjs) asks for a rewrite when a reply promises later
// work with nothing set up to do it, but it is soft: a reply that still promises is kept.
// Seen live: the Chairman asked Amara "What does Samuel Dube want?"; she answered "I'll get
// in touch with Samuel Dube right away and let you know", and nothing ever happened.
//
// Now a promise that survives the rewrite is turned into a handoff, the same tracked work
// a direct instruction creates (lib/chairman-handoffs.mjs): if she names someone to
// contact, she calls them and reports back; otherwise she reports back on the question.
// Only the Chairman's own people are held to this; outsiders' promises are their own.

import {sql} from '../backend/src/db.mjs';
import {createHandoff} from './chairman-handoffs.mjs';
import {promisesLaterWork} from './promise-check.mjs';

/** The instruction recorded on the handoff: his question and what was promised, in their words. */
export function promiseInstruction(chairmanMessage, reply) {
  const clip = (text, n) => String(text || '').replace(/\s+/g, ' ').trim().slice(0, n);
  return `The Chairman asked: "${clip(chairmanMessage, 200)}". You told him: "${clip(reply, 240)}". Do what you promised and report back.`;
}

/** The one person (other than the speaker) a reply names by full name, or null when none or several. */
export function promisedCounterpart(reply, directory, selfId) {
  const text = String(reply || '').toLowerCase();
  const named = directory.filter(p => p.id !== selfId && p.name && text.includes(p.name.toLowerCase()));
  return named.length === 1 ? named[0] : null;
}

/**
 * Turns a kept promise into a handoff. Returns the handoff, or null when there is nothing
 * to hold the speaker to. One per Chairman message (idempotent by operation key).
 */
export async function followThroughOnPromise({user, world, contact, body, reply, outgoingId}) {
  if (contact.kind !== 'internal' || !promisesLaterWork(reply)) return null;
  const directory = await sql('SELECT id,name,title,company,kind FROM contacts WHERE user_id=$1 AND world_id=$2', [user.id, world.id]);
  const counterpart = promisedCounterpart(reply, directory, contact.id);
  console.warn('[Reply] promise turned into a handoff', counterpart ? 'referral' : 'work');
  return createHandoff({
    userId: user.id, worldId: world.id, kind: counterpart ? 'referral' : 'work', assignee: contact, counterpart,
    instruction: promiseInstruction(body, reply), sourceType: 'message', sourceId: outgoingId,
    reportBack: true, operationKey: 'promise-handoff:' + outgoingId
  });
}
