// World engine stage: people answer texts they could not answer at the time.
//
// When every provider is busy, a Chairman message is saved without a reply. Real
// people reply late, so this stage answers the latest unanswered message per person
// in the background (where slower providers get more time), a few at a time.
// Attempts are counted on the message, so one that keeps failing stops after a while.

import {sql} from '../backend/src/db.mjs';
import {backgroundWaitingForCapacity} from '../backend/src/ai.mjs';
import {answerLateMessage} from '../backend/src/world.mjs';
import {withDirectAiScope} from './autonomous-ai-budget.mjs';

/** Messages answered per pass. */
const REPLIES_PER_PASS = 3;
/** Tries per message before it is left unanswered. */
export const MAX_REPLY_ATTEMPTS = 6;
/** Gives the live reply time to finish before the stage steps in. */
const MIN_AGE_MINUTES = 2;
/** Older messages are left alone: a reply days later would read oddly. */
const MAX_AGE_HOURS = 24;
/** Minimum gap between tries on the same message. */
const RETRY_GAP_MINUTES = 4;

// The latest Chairman text or email to each person that has no reply after it.
const CANDIDATES_SQL = `
SELECT m.id FROM messages m
WHERE m.user_id=$1 AND m.direction='outgoing' AND m.channel IN ('chat','email') AND m.reply_expected
  AND m.created_at < now()-($2::int*interval '1 minute') AND m.created_at > now()-($3::int*interval '1 hour')
  AND coalesce(m.reply_attempts,0) < $4
  AND (m.reply_attempt_at IS NULL OR m.reply_attempt_at < now()-($5::int*interval '1 minute'))
  AND NOT EXISTS(SELECT 1 FROM messages r WHERE r.user_id=m.user_id AND r.contact_id=m.contact_id AND r.created_at>m.created_at
                 AND (r.direction='incoming' OR (r.direction='outgoing' AND r.channel IN ('chat','email'))))
ORDER BY m.created_at LIMIT $6`;

/** Answers unanswered messages. Returns how many replies were delivered. */
export async function processLateReplies(userId) {
  const candidates = await sql(CANDIDATES_SQL,
    [userId, MIN_AGE_MINUTES, MAX_AGE_HOURS, MAX_REPLY_ATTEMPTS, RETRY_GAP_MINUTES, REPLIES_PER_PASS]
  ).catch(error => {
    if (error.code === '42703') return []; // columns not migrated yet
    throw error;
  });
  let delivered = 0;
  for (const {id} of candidates) {
    // Claim the message first, so overlapping passes never answer it twice.
    const [message] = await sql(
      `UPDATE messages SET reply_attempts=coalesce(reply_attempts,0)+1, reply_attempt_at=now()
       WHERE id=$1 AND user_id=$2 AND (reply_attempt_at IS NULL OR reply_attempt_at < now()-($3::int*interval '1 minute'))
       RETURNING *`,
      [id, userId, RETRY_GAP_MINUTES]
    );
    if (!message) continue;
    const answered = await withDirectAiScope(userId, () => answerLateMessage(userId, message), {background: true})
      .catch(error => {
        console.warn('[Late replies] deferred', error.code || error.name);
        return false;
      });
    if (answered) delivered++;
    // Every provider was resting: that was not a real try. Give it back so the message
    // keeps waiting (up to MAX_AGE_HOURS) instead of being abandoned after a short outage.
    else if (backgroundWaitingForCapacity()) {
      await sql('UPDATE messages SET reply_attempts=greatest(0,coalesce(reply_attempts,0)-1) WHERE id=$1 AND user_id=$2',
        [message.id, userId]);
    }
  }
  return delivered;
}
