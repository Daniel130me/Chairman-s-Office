// Chairman handoffs: the shared record of work the Chairman hands to someone, and
// the follow-through on it. See chairman-handoffs-schema.mjs for the model.
//
// Lifecycle:
//   1. createHandoff() records it (from a text, a call tool, or a delegated callback)
//      and, where people need to talk, queues the colleague conversation:
//        referral: the assignee calls the outside counterpart;
//        relayed work: whoever relayed it briefs the assignee.
//   2. handoffContext() puts it in every involved character's prompt, so nobody
//      claims not to know about it.
//   3. processChairmanHandoffs() (world engine stage) waits for any conversation,
//      has the assignee write their report from real records, texts it to the
//      Chairman and, when asked, rings him back.
//
// Everything here follows from an explicit Chairman instruction, so its AI calls run
// in the direct scope: they work even when autonomous character activity is paused.

import {recordStandingOrder, standingOrderNote} from './standing-orders.mjs';
import {sql, one, uid, transaction} from '../backend/src/db.mjs';
import {ask} from '../backend/src/ai.mjs';
import {withDirectAiScope} from './autonomous-ai-budget.mjs';
import {startColleagueCall, resolveColleagueRecipient} from './colleague-calls.mjs';
import {characterContext, enqueueCharacterMemory} from './character-intelligence.mjs';
import {realWorldDecisionContext} from './real-world-context.mjs';
import {humanizeCharacterText, HUMAN_VOICE_RULES} from './human-voice.mjs';
import {deliverInvitePush} from './push.mjs';
import {HANDOFF_LOOKBACK_DAYS, MAX_HANDOFFS_IN_CONTEXT, MAX_HANDOFF_ATTEMPTS, MAX_CONVERSATION_WAIT_MINUTES, mayContainHandoff, parseHandoffIntent, parseHandoffReport, isSelfReference, reportDelayMinutes, handoffContextText, handoffConfirmationNote, setsFutureRule} from './chairman-handoff-rules.mjs';

/** Handoffs processed per engine pass; each costs one AI call. */
const HANDOFFS_PER_PASS = 3;

const contactColumns = 'id,name,title,company,kind,temperament,agenda,expertise';

/**
 * Records a handoff and starts any conversation it needs. Idempotent on operationKey,
 * so a retried request never creates a second one.
 * @returns {Promise<object>} the handoff row
 */
export async function createHandoff({
  userId, worldId, kind, assignee, relayedBy = null, counterpart = null,
  instruction, sourceType, sourceId, reportBack = true, reportInMinutes = null, operationKey
}) {
  const delay = kind === 'callback' ? 0 : reportDelayMinutes(kind, reportInMinutes);
  const handoff = await transaction(async q => {
    const [created] = await q(
      `INSERT INTO chairman_handoffs(id,user_id,world_id,kind,assignee_id,relayed_by_id,counterpart_id,instruction,
         source_type,source_id,report_back,next_attempt_at,operation_key)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,now()+($12::int*interval '1 minute'),$13)
       ON CONFLICT(user_id,operation_key) DO NOTHING RETURNING *`,
      [uid(), userId, worldId, kind, assignee.id, relayedBy?.id || null, counterpart?.id || null,
        String(instruction).slice(0, 500), sourceType, String(sourceId), kind !== 'callback' && reportBack, delay, operationKey]
    );
    if (!created) {
      const [existing] = await q('SELECT * FROM chairman_handoffs WHERE user_id=$1 AND operation_key=$2', [userId, operationKey]);
      return {...existing, alreadyExists: true};
    }
    await q('INSERT INTO events(id,user_id,world_id,contact_id,kind,title,body) VALUES($1,$2,$3,$4,$5,$6,$7)', [
      uid(), userId, worldId, assignee.id, 'handoff-created',
      kind === 'callback' ? assignee.name + ' asked to call you' : 'Handed to ' + assignee.name,
      String(instruction).slice(0, 500)
    ]);
    return created;
  });
  if (handoff.alreadyExists || kind === 'callback') return handoff;

  // The conversation people would really have. A referral: the assignee calls the
  // outside party. Relayed work: the relayer briefs the assignee.
  const conversation = kind === 'referral'
    ? {callerId: assignee.id, recipient: counterpart, reason: 'The Chairman asked me to take this up with you: ' + instruction}
    : relayedBy && relayedBy.id !== assignee.id
      ? {callerId: relayedBy.id, recipient: assignee, reason: 'Passing on the Chairman’s instruction for you to handle and report back on: ' + instruction}
      : null;
  if (conversation) {
    try {
      const {call} = await startColleagueCall({
        userId, worldId, callerId: conversation.callerId, recipientLabel: conversation.recipient.name,
        reason: conversation.reason, reportToChairman: false, operationKey: 'handoff:' + handoff.id
      });
      await sql('UPDATE chairman_handoffs SET colleague_call_id=$3,updated_at=now() WHERE id=$1 AND user_id=$2', [handoff.id, userId, call.id]);
      handoff.colleague_call_id = call.id;
    } catch (error) {
      // The handoff still stands without the conversation; the report says what happened.
      console.warn('[Handoffs] conversation not queued', error.name || 'Error');
    }
  }
  return handoff;
}

/** The handoff block for one character's prompt (empty string when there are none). */
export async function handoffContext(userId, contactId) {
  const rows = await sql(
    `SELECT h.*, a.name assignee_name, a.title assignee_title, r.name relayer_name,
       cp.name counterpart_name, cp.company counterpart_company
     FROM chairman_handoffs h
     JOIN contacts a ON a.id=h.assignee_id AND a.user_id=h.user_id
     LEFT JOIN contacts r ON r.id=h.relayed_by_id AND r.user_id=h.user_id
     LEFT JOIN contacts cp ON cp.id=h.counterpart_id AND cp.user_id=h.user_id
     WHERE h.user_id=$1 AND (h.assignee_id=$2 OR h.relayed_by_id=$2 OR h.counterpart_id=$2)
       AND h.status<>'cancelled' AND h.created_at>now()-($3::int*interval '1 day')
     ORDER BY h.created_at DESC LIMIT $4`,
    [userId, contactId, HANDOFF_LOOKBACK_DAYS, MAX_HANDOFFS_IN_CONTEXT]
  ).catch(error => {
    // A missing table (migration not yet applied) must not break replies or calls.
    console.warn('[Handoffs] context unavailable', error.code || error.name);
    return [];
  });
  return handoffContextText(rows, contactId);
}

const ROUTER_RULES = [
  'You read one message the Chairman of a company group sent to one person, and decide whether he is handing work to someone.',
  'Return JSON only: {"action":"none|work|referral|callback|standing","assignee":"","counterpart":"","task":"","reportBack":true,"reportInMinutes":null}.',
  'work: someone must go away and do something (look into, handle, prepare, review, negotiate, sort out) and come back to him. Example to Amara: "Have the CFO look into the Helix numbers and get back to me" -> work, assignee "CFO".',
  'Also work when he gives the person he is messaging a job to do and report back later: "Handle this and update me" -> work, assignee "you".',
  'referral: he wants one of his people to deal with an outside party. Example to an outside contact: "Please talk to my CFO about it" -> referral, assignee "CFO", counterpart "this-contact". Example to Amara: "Get Daniel to call the Helix people about their offer" -> referral, assignee "Daniel", counterpart "Helix" person\'s name from the directory.',
  'callback: he only wants someone to phone him now or at a set time ("tell David to call me", "call me in five minutes"). Never for a rule about future calls. Return {"action":"callback"}.',
  'standing: a lasting rule for how someone should behave from now on, not a one-off job ("whenever you call and I miss it, text me", "always copy Daniel on deals", "stop calling me before 9"). assignee is who must follow it ("you" for the person messaged); task restates the rule in one plain sentence addressed to them.',
  'none: anything that can be answered in the reply itself, a question, small talk, an opinion, or a request to call or meet without handing over work.',
  'assignee: a name or job title from the directory, or "you" for the person he is messaging. counterpart: a directory name, or "this-contact" when the outside party is the person he is messaging; empty for work.',
  'task: restate what he wants done in one plain sentence, including what the matter is about, using the recent conversation to say what "this" or "it" refers to.',
  'reportBack: false only if he says he does not need to hear back. reportInMinutes: only if he names a time ("in 10 minutes", "within the hour" -> 60); otherwise null.',
  'Never invent people. Use only the directory.'
].join(' ');

/**
 * Turns a Chairman text into a handoff when it is one.
 * @returns {Promise<null|{handoff:object,note:string}>} null when the message hands nothing over
 */
export async function routeChairmanText({user, world, contact, body, outgoingId}) {
  if (!mayContainHandoff(body)) return null;
  const [directory, recent] = await Promise.all([
    sql(`SELECT ${contactColumns} FROM contacts WHERE user_id=$1 AND world_id=$2 ORDER BY kind,title,name`, [user.id, world.id]),
    sql('SELECT direction,body FROM messages WHERE user_id=$1 AND contact_id=$2 ORDER BY created_at DESC LIMIT 8', [user.id, contact.id])
  ]);
  const futureRule = setsFutureRule(body);
  const intent = await ask(ROUTER_RULES, JSON.stringify({
    chairmanMessage: body,
    // When true he is setting a rule for the future: answer standing unless he plainly hands over one-off work.
    setsAFutureRule: futureRule,
    messagedPerson: {name: contact.name, title: contact.title, company: contact.company, insideTheGroup: contact.kind === 'internal'},
    recentConversation: recent.reverse().map(m => (m.direction === 'outgoing' ? 'Chairman: ' : contact.name + ': ') + m.body),
    directory: directory.map(p => ({name: p.name, title: p.title, company: p.company, insideTheGroup: p.kind === 'internal'}))
  }), {json: true, fallback: null, validate: parseHandoffIntent});
  // A clear future rule is never lost to a missing or mistaken reading: it is kept for
  // the person he is messaging, in his own words.
  if (futureRule && (!intent || ['none', 'callback'].includes(intent.action))) {
    return routeStandingOrder({user, world, contact, intent: {assignee: 'you', task: body}, outgoingId, directory});
  }
  if (!intent || intent.action === 'none' || intent.action === 'callback') return null;
  if (intent.action === 'standing') return routeStandingOrder({user, world, contact, intent, outgoingId, directory});

  const byId = new Map(directory.map(p => [p.id, p]));
  const resolve = async label => {
    if (isSelfReference(label)) return byId.get(contact.id) || null;
    const match = await resolveColleagueRecipient(user.id, world.id, label);
    return match.contact ? byId.get(match.contact.id) || null : null;
  };
  const assignee = await resolve(intent.assignee);
  // Only the Chairman's own people can be handed work; otherwise let the reply ask who he means.
  if (!assignee || assignee.kind !== 'internal') return null;
  let counterpart = null;
  if (intent.action === 'referral') {
    counterpart = intent.counterpart === 'this-contact' ? byId.get(contact.id) : await resolve(intent.counterpart);
    if (!counterpart || counterpart.id === assignee.id) return null;
  }
  const kind = counterpart ? 'referral' : 'work';
  const relayedBy = contact.id !== assignee.id && contact.kind === 'internal' && contact.id !== counterpart?.id
    ? byId.get(contact.id) : null;

  const handoff = await createHandoff({
    userId: user.id, worldId: world.id, kind, assignee, relayedBy, counterpart,
    instruction: intent.task, sourceType: 'message', sourceId: outgoingId,
    reportBack: intent.reportBack, reportInMinutes: intent.reportInMinutes,
    operationKey: 'message-handoff:' + outgoingId
  });
  return {
    handoff,
    note: handoffConfirmationNote({kind, assignee, counterpart, contactId: contact.id, reportBack: intent.reportBack})
  };
}

/** A lasting rule for one person: recorded on their own record, never "completed". */
async function routeStandingOrder({user, world, contact, intent, outgoingId, directory}) {
  const byId = new Map(directory.map(p => [p.id, p]));
  let assignee = null;
  if (isSelfReference(intent.assignee)) assignee = contact;
  else {
    const match = await resolveColleagueRecipient(user.id, world.id, intent.assignee);
    assignee = match.contact ? byId.get(match.contact.id) || null : null;
  }
  if (!assignee) return null;
  // Relaying a rule ("tell Daniel to always...") only makes sense through his own people.
  if (assignee.id !== contact.id && contact.kind !== 'internal') return null;
  const order = await recordStandingOrder({
    userId: user.id, worldId: world.id, contactId: assignee.id,
    relayedById: assignee.id === contact.id ? null : contact.id,
    instruction: intent.task, sourceType: 'message', sourceId: outgoingId,
    operationKey: 'standing:' + outgoingId
  });
  if (!order) return null;
  return {standingOrder: order, note: standingOrderNote({assignee, contactId: contact.id})};
}

/**
 * Records a handoff given on a voice call (the delegate_work tool). Same rules as texts,
 * with the call model's structured arguments instead of a parse.
 * @returns {Promise<{handoff:object,assignee:object,counterpart:object|null}>}
 */
export async function handoffFromCall({call, assigneeLabel, counterpartLabel, task, reportBack, reportInMinutes, toolCallId}) {
  const speaker = await one(`SELECT ${contactColumns} FROM contacts WHERE id=$1 AND user_id=$2`, [call.contact_id, call.user_id]);
  if (!speaker) throw new Error('The executive on this call is no longer available.');
  const resolveLabel = async label => {
    if (!label || isSelfReference(label)) return speaker;
    const match = await resolveColleagueRecipient(call.user_id, call.world_id, label);
    if (!match.contact) throw new Error(match.ambiguous ? 'More than one person matches that name. Ask which one he means.' : 'Nobody by that name or role is in the directory. Ask who he means.');
    return one(`SELECT ${contactColumns} FROM contacts WHERE id=$1 AND user_id=$2`, [match.contact.id, call.user_id]);
  };
  const assignee = await resolveLabel(assigneeLabel);
  if (assignee.kind !== 'internal') throw new Error('Only someone in the Chairman’s own team can be handed this. Ask who should own it.');
  const counterpart = counterpartLabel ? await resolveLabel(counterpartLabel) : null;
  if (counterpart && counterpart.id === assignee.id) throw new Error('The person to speak with must be someone other than the owner.');
  const kind = counterpart ? 'referral' : 'work';
  const handoff = await createHandoff({
    userId: call.user_id, worldId: call.world_id, kind, assignee,
    relayedBy: assignee.id === speaker.id ? null : speaker, counterpart,
    instruction: task, sourceType: 'voice-call', sourceId: call.id,
    reportBack: reportBack !== false, reportInMinutes, operationKey: 'call-handoff:' + call.id + ':' + toolCallId
  });
  return {handoff, assignee, counterpart};
}

/**
 * Records a delegated callback ("tell David to call me") so David knows why he is
 * calling, and so the relayer and David both see it afterwards.
 */
export async function recordCallbackHandoff({userId, worldId, assigneeId, relayedById, reason, operationKey}) {
  if (!assigneeId || !relayedById || assigneeId === relayedById || !reason) return null;
  const people = await sql(`SELECT ${contactColumns} FROM contacts WHERE user_id=$1 AND id=ANY($2::uuid[])`, [userId, [assigneeId, relayedById]]);
  const assignee = people.find(p => p.id === assigneeId), relayedBy = people.find(p => p.id === relayedById);
  if (!assignee || !relayedBy) return null;
  return createHandoff({
    userId, worldId, kind: 'callback', assignee, relayedBy, instruction: reason,
    sourceType: 'callback', sourceId: operationKey, reportBack: false, operationKey: 'callback-handoff:' + operationKey
  }).catch(error => {
    console.warn('[Handoffs] callback not recorded', error.code || error.name);
    return null;
  });
}

const REPORT_RULES = [
  'You are writing the message you now send the Chairman to report back on work he handed you.',
  'Write as yourself, in first person, to him, the way a senior professional texts their boss: plain text, two to five sentences, no lists, no headings.',
  'Say what you actually did and learned, using only the supplied records: the conversation transcript if there is one, the company figures and your own knowledge. Never claim a payment, signature, approval, hire or deal happened unless a record shows it.',
  'If you could not reach the person, say so plainly and what you will do next.',
  'Give your own honest view and a recommendation in keeping with your personality, incentives and relationship with him. You may disagree with him or warn him.',
  'End with the decision or input you need from him, if any.',
  'Return JSON only: {"report":"","callChairman":true}. callChairman is true when it is worth a quick call, which is usual when he asked you to get back to him.'
].join(' ');

/** The world engine stage: report back on handoffs that are due. */
export async function processChairmanHandoffs(userId) {
  const due = await sql(
    `WITH due AS (
       SELECT id FROM chairman_handoffs
       WHERE user_id=$1 AND status='open' AND kind<>'callback' AND next_attempt_at<=now() AND attempts<$2
       ORDER BY next_attempt_at LIMIT $3 FOR UPDATE SKIP LOCKED)
     UPDATE chairman_handoffs h SET attempts=h.attempts+1, next_attempt_at=now()+interval '5 minutes', updated_at=now()
     FROM due WHERE h.id=due.id RETURNING h.*`,
    [userId, MAX_HANDOFF_ATTEMPTS, HANDOFFS_PER_PASS]
  ).catch(error => {
    if (error.code === '42P01') return []; // table not migrated yet
    throw error;
  });
  for (const handoff of due) {
    try {
      await reportOnHandoff(handoff);
    } catch (error) {
      console.warn('[Handoffs] report deferred', error.code || error.name);
      if (handoff.attempts >= MAX_HANDOFF_ATTEMPTS) {
        await sql("UPDATE chairman_handoffs SET status='failed',last_error_code=$3,updated_at=now() WHERE id=$1 AND user_id=$2 AND status='open'",
          [handoff.id, userId, String(error.code || error.name || 'Error').slice(0, 80)]);
      } else {
        await sql('UPDATE chairman_handoffs SET last_error_code=$3,next_attempt_at=now()+($4::int*interval \'1 minute\') WHERE id=$1 AND user_id=$2',
          [handoff.id, userId, String(error.code || error.name || 'Error').slice(0, 80), 5 * handoff.attempts]);
      }
    }
  }
  return due.length;
}

async function reportOnHandoff(handoff) {
  const {user_id: userId, world_id: worldId} = handoff;
  const conversation = handoff.colleague_call_id
    ? await one('SELECT id,status,conversation_id,started_at FROM colleague_calls WHERE id=$1 AND user_id=$2', [handoff.colleague_call_id, userId])
    : null;
  const waitedMinutes = (Date.now() - new Date(handoff.created_at).getTime()) / 60000;
  if (conversation?.status === 'pending' && waitedMinutes < MAX_CONVERSATION_WAIT_MINUTES) {
    // Not a failed attempt: the conversation simply has not happened yet.
    await sql("UPDATE chairman_handoffs SET attempts=greatest(0,attempts-1),next_attempt_at=now()+interval '2 minutes' WHERE id=$1 AND user_id=$2", [handoff.id, userId]);
    return;
  }

  const ids = [handoff.assignee_id, handoff.relayed_by_id, handoff.counterpart_id].filter(Boolean);
  const [people, chairman, transcript, sourceExchange, externalContext] = await Promise.all([
    sql(`SELECT ${contactColumns} FROM contacts WHERE user_id=$1 AND id=ANY($2::uuid[])`, [userId, ids]),
    one('SELECT name FROM users WHERE id=$1', [userId]),
    conversation?.conversation_id
      ? sql('SELECT sender_name,body FROM world_conversation_messages WHERE user_id=$1 AND conversation_id=$2 ORDER BY created_at LIMIT 40', [userId, conversation.conversation_id])
      : [],
    handoff.source_type === 'message' && /^[0-9a-f-]{36}$/i.test(handoff.source_id)
      ? sql(`SELECT m.direction,m.body FROM messages m JOIN messages s ON s.id=$2 AND s.user_id=m.user_id AND s.contact_id=m.contact_id
             WHERE m.user_id=$1 AND m.created_at<=s.created_at ORDER BY m.created_at DESC LIMIT 8`, [userId, handoff.source_id])
      : [],
    realWorldDecisionContext(userId, 6)
  ]);
  const byId = new Map(people.map(p => [p.id, p]));
  const assignee = byId.get(handoff.assignee_id);
  if (!assignee) throw Object.assign(new Error('Assignee unavailable'), {code: 'ASSIGNEE_UNAVAILABLE'});
  const relayer = byId.get(handoff.relayed_by_id), counterpart = byId.get(handoff.counterpart_id);
  const knowledge = await characterContext(userId, assignee.id, externalContext);

  const raw = await withDirectAiScope(userId, () => ask(
    'You are ' + assignee.name + ', ' + assignee.title + ' at ' + assignee.company + '. Temperament: ' + assignee.temperament + '. Your own agenda: ' + assignee.agenda + '. '
      + REPORT_RULES + ' ' + HUMAN_VOICE_RULES,
    JSON.stringify({
      chairman: chairman?.name || 'the Chairman',
      instruction: handoff.instruction,
      passedOnBy: relayer ? relayer.name + ', ' + relayer.title : null,
      outsideParty: counterpart ? {name: counterpart.name, title: counterpart.title, company: counterpart.company} : null,
      conversation: conversation ? {outcome: conversation.status, transcript: transcript.map(t => t.sender_name + ': ' + t.body)} : null,
      whatTheChairmanWasDiscussing: sourceExchange.reverse().map(m => (m.direction === 'outgoing' ? 'Chairman: ' : 'Them: ') + m.body),
      yourMemories: knowledge.memories?.slice?.(0, 12) || [],
      yourGoals: knowledge.goals || [],
      realWorldContext: externalContext
    }),
    {json: true, fallback: null, validate: parseHandoffReport}
  ), {background: true});
  if (!raw) throw Object.assign(new Error('Report unavailable'), {code: 'AI_REPORT_UNAVAILABLE'});
  const report = humanizeCharacterText(raw.report, {speakerName: assignee.name, channel: 'chat'});
  const wantsCall = handoff.report_back && raw.callChairman;

  const invite = await transaction(async q => {
    const [locked] = await q("SELECT id FROM chairman_handoffs WHERE id=$1 AND user_id=$2 AND status='open' FOR UPDATE", [handoff.id, userId]);
    if (!locked) return null;
    const [message] = await q(
      `INSERT INTO messages(id,user_id,world_id,contact_id,direction,channel,body,client_message_key)
       VALUES($1,$2,$3,$4,'incoming','chat',$5,$6) ON CONFLICT DO NOTHING RETURNING id`,
      [uid(), userId, worldId, assignee.id, report, handoff.id]
    );
    await q('UPDATE contacts SET last_contact_at=now() WHERE id=$1 AND user_id=$2', [assignee.id, userId]);
    await q('INSERT INTO events(id,user_id,world_id,contact_id,kind,title,body) VALUES($1,$2,$3,$4,$5,$6,$7)',
      [uid(), userId, worldId, assignee.id, 'handoff-reported', 'Update from ' + assignee.name, report.slice(0, 500)]);
    let created = null;
    if (wantsCall) {
      [created] = await q(
        `INSERT INTO invites(id,user_id,world_id,contact_id,kind,subject,preview,reason,due_at,schedule_key)
         VALUES($1,$2,$3,$4,'network',$5,$6,$7,now(),$8) ON CONFLICT(user_id,schedule_key) DO NOTHING RETURNING id`,
        [uid(), userId, worldId, assignee.id, 'Incoming call · ' + assignee.name, report.slice(0, 240),
          'Reporting back on what you asked me to handle: ' + handoff.instruction, 'handoff-report:' + handoff.id]
      );
    }
    await q(`UPDATE chairman_handoffs SET status='reported',report=$3,report_message_id=$4,report_invite_id=$5,
               reported_at=now(),updated_at=now(),last_error_code=NULL WHERE id=$1 AND user_id=$2`,
      [handoff.id, userId, report, message?.id || null, created?.id || null]);
    // The assignee keeps a durable memory of what they told him.
    await enqueueCharacterMemory(q, {
      userId, worldId, contactId: assignee.id, sourceType: 'chairman-handoff', sourceId: handoff.id,
      context: {instruction: handoff.instruction, passedOnBy: relayer?.name || null, outsideParty: counterpart?.name || null, reportSentToChairman: report}
    });
    return created;
  });
  if (invite?.id) await deliverInvitePush(invite.id).catch(error => console.warn('[Handoffs] report call push deferred', error.name || 'Error'));
}
