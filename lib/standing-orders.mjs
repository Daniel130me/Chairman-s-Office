// Standing orders (see lib/standing-orders-schema.mjs): recording them, and showing
// them to the person they bind. Whether they are obeyed is never decided here; the
// person's own AI turn decides, in character, every time it matters.

import {sql, transaction, uid} from '../backend/src/db.mjs';

/** Active orders kept per person; the oldest is retired when a new one arrives. */
export const MAX_ACTIVE_STANDING_ORDERS = 5;
const MAX_INSTRUCTION_LENGTH = 500;

/** How every character is told to treat their standing orders. */
export const STANDING_ORDER_RULES = 'These are lasting wishes of the Chairman, not laws: each time one applies, you decide as the person you are whether to follow it. '
  + 'Keep reasonable ones; a professional normally complies. Unfair ones, or ones piled on when you are already stretched, wear your patience down fastest. '
  + 'React the way your personality would, and escalate like a real person: comply quietly, comply but say how you feel, negotiate a version that works for you '
  + '("fine, but only when it is urgent"), or adapt around his habits (for example, text first instead of calling). Ignoring one outright is a last resort and has consequences. '
  + 'Newer instructions override older ones where they conflict.';

/**
 * Records a standing order for one person. Idempotent per operation key.
 * @returns {Promise<object|null>} the order, or null if the key was already used
 */
export async function recordStandingOrder({userId, worldId, contactId, relayedById = null, instruction, sourceType, sourceId, operationKey}) {
  const text = String(instruction || '').replace(/\s+/g, ' ').trim().slice(0, MAX_INSTRUCTION_LENGTH);
  if (!text || !contactId || !operationKey) return null;
  return transaction(async q => {
    const [order] = await q(
      `INSERT INTO chairman_standing_orders(id,user_id,world_id,contact_id,relayed_by_id,instruction,source_type,source_id,operation_key)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT(user_id,operation_key) DO NOTHING RETURNING *`,
      [uid(), userId, worldId, contactId, relayedById, text, sourceType, sourceId, operationKey]
    );
    if (!order) return null;
    // Keep the newest few in force; retiring (not deleting) keeps the history.
    await q(
      `UPDATE chairman_standing_orders SET status='retired' WHERE user_id=$1 AND contact_id=$2 AND status='active'
         AND id NOT IN (SELECT id FROM chairman_standing_orders WHERE user_id=$1 AND contact_id=$2 AND status='active'
                        ORDER BY created_at DESC LIMIT $3)`,
      [userId, contactId, MAX_ACTIVE_STANDING_ORDERS]
    );
    await q('INSERT INTO events(id,user_id,world_id,kind,title,body) VALUES($1,$2,$3,$4,$5,$6)',
      [uid(), userId, worldId, 'standing-order', 'Standing instruction given', text]);
    return order;
  });
}

/** Active orders for one person, newest first, as plain data for prompts. */
export async function standingOrdersFor(userId, contactId) {
  const rows = await sql(
    `SELECT instruction, created_at FROM chairman_standing_orders
     WHERE user_id=$1 AND contact_id=$2 AND status='active' ORDER BY created_at DESC LIMIT $3`,
    [userId, contactId, MAX_ACTIVE_STANDING_ORDERS]
  ).catch(error => {
    // A missing table (migration not yet applied) must not break replies or calls.
    console.warn('[Standing orders] unavailable', error.code || error.name);
    return [];
  });
  return rows.map(r => ({instruction: r.instruction, since: r.created_at}));
}

/** One prompt line, or '' when the person has no standing orders. */
export function standingOrdersText(orders) {
  if (!orders?.length) return '';
  return 'Standing instructions the Chairman has given you, newest first: '
    + orders.map(o => '"' + o.instruction + '"').join('; ') + '. ' + STANDING_ORDER_RULES;
}

/** Added to the reply prompt right after the Chairman gives the order. */
export function standingOrderNote({assignee, contactId}) {
  if (assignee.id === contactId) {
    return 'He has just given you a standing instruction (recorded). React honestly as yourself: accept it, or push back if that is how you feel.';
  }
  return 'You have agreed to pass his standing instruction on to ' + assignee.name + ' (recorded; they now know it). Confirm briefly.';
}
