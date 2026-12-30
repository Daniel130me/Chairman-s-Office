// World engine stage: each person's standing with the Chairman follows what he does.
//
// Every pass, recorded events since the last pass (calls he missed or took, messages
// he left unanswered, proposals he approved or rejected, work delivered, his
// assessments, long silences) are applied once each to the person's trust, respect,
// tension, loyalty and reputation (lib/chairman-standing-rules.mjs). Each change is
// written to relationship_outcomes with its reason, which is what the contact card
// shows under "Recent changes". No AI is called, so this costs nothing.

import {sql, transaction, uid} from '../backend/src/db.mjs';
import {
  standingAfter, netChange, changedNothing,
  LOOKBACK_DAYS, IGNORED_AFTER_HOURS, NEGLECT_DAYS
} from './chairman-standing-rules.mjs';
import {MISSED_CALLS_COUNT} from './call-reliability.mjs';

/** Events applied per pass. A backlog clears over a few passes instead of one burst. */
const EVENTS_PER_PASS = 30;

// Every event of the last LOOKBACK_DAYS not yet in the ledger, oldest first.
// $1 user, $2 lookback days, $3 hours before a message counts as ignored,
// $4 days before silence counts as neglect, $5 limit, $6 whether missed calls count
// (lib/call-reliability.mjs).
const CANDIDATES_SQL = `
WITH candidates AS (
  -- Their calls he missed or declined.
  SELECT i.world_id, i.contact_id, 'standing:invite:'||i.id AS source_key,
    CASE i.status WHEN 'missed' THEN 'call-missed' ELSE 'call-declined' END AS kind,
    CASE i.status WHEN 'missed' THEN 'You missed their call' ELSE 'You declined their call' END
      || coalesce(': '||nullif(i.subject,''), '') AS reason,
    i.created_at AS occurred_at
  FROM invites i
  WHERE i.user_id=$1 AND i.created_at > now()-($2::int*interval '1 day')
    AND (i.status='declined' OR (i.status='missed' AND $6::boolean))
  UNION ALL
  -- Calls he held with them.
  SELECT c.world_id, c.contact_id, 'standing:call:'||c.id, 'call-held', 'You spoke with them on a call', c.started_at
  FROM calls c
  WHERE c.user_id=$1 AND c.status='completed' AND c.started_at > now()-($2::int*interval '1 day')
  UNION ALL
  -- A message they started that got no message or call back within the window.
  -- Replies to his own messages and voicemail notes after a missed call are left out:
  -- the first is a conversation that ended, the second is already counted as the missed call.
  SELECT m.world_id, m.contact_id, 'standing:ignored:'||m.id, 'message-ignored',
    'Their message went unanswered for two days', m.created_at
  FROM messages m
  WHERE m.user_id=$1 AND m.direction='incoming' AND m.channel IN ('chat','email')
    AND m.source_invite_id IS NULL AND m.source_call_id IS NULL
    AND m.created_at > now()-($2::int*interval '1 day') AND m.created_at < now()-($3::int*interval '1 hour')
    AND NOT EXISTS (SELECT 1 FROM messages o WHERE o.user_id=m.user_id AND o.contact_id=m.contact_id AND o.direction='outgoing'
      AND o.created_at BETWEEN m.created_at-interval '24 hours' AND m.created_at+($3::int*interval '1 hour'))
    AND NOT EXISTS (SELECT 1 FROM calls c WHERE c.user_id=m.user_id AND c.contact_id=m.contact_id AND c.status='completed'
      AND c.started_at BETWEEN m.created_at AND m.created_at+($3::int*interval '1 hour'))
  UNION ALL
  -- Their proposals he decided on.
  SELECT a.world_id, a.requested_by_contact_id, 'standing:proposal:'||a.id,
    CASE WHEN a.status='rejected' THEN 'proposal-rejected' ELSE 'proposal-approved' END,
    CASE WHEN a.status='rejected' THEN 'You rejected their proposal: ' ELSE 'You approved their proposal: ' END || a.title,
    a.decided_at
  FROM action_requests a
  WHERE a.user_id=$1 AND a.requested_by_contact_id IS NOT NULL AND a.decided_at > now()-($2::int*interval '1 day')
    AND a.status IN ('approved','executing','executed','rejected')
  UNION ALL
  -- Work they delivered with a report on file.
  SELECT t.world_id, t.assignee_id, 'standing:delivered:'||t.id, 'work-delivered', 'They delivered: '||t.title, t.completed_at
  FROM business_tasks t
  WHERE t.user_id=$1 AND t.status='completed' AND t.outcome_document_id IS NOT NULL
    AND t.completed_at > now()-($2::int*interval '1 day')
  UNION ALL
  -- His own assessments of them, unless withdrawn or replaced.
  SELECT x.world_id, x.contact_id, 'standing:assessment:'||x.id,
    CASE WHEN (SELECT coalesce(sum(v::numeric),0) FROM jsonb_each_text(x.impacts) e(k,v)) >= 0
      THEN 'assessment-positive' ELSE 'assessment-negative' END,
    'Your assessment: '||x.reason, x.occurred_at
  FROM character_consequences x
  WHERE x.user_id=$1 AND x.source_type='chairman-assessment' AND x.outcome<>'withdrawn' AND x.impacts<>'{}'::jsonb
    AND x.occurred_at > now()-($2::int*interval '1 day')
    AND NOT EXISTS (SELECT 1 FROM character_consequences s WHERE s.supersedes_id=x.id)
  UNION ALL
  -- Employees he has not messaged or spoken to for a fortnight, once per fortnight of silence.
  SELECT n.world_id, n.contact_id,
    'standing:neglect:'||n.contact_id||':'||to_char(n.last_at,'YYYY-MM-DD"T"HH24:MI')||':'||p.period,
    'neglected', (p.period*2)||' weeks without a message or call from you',
    n.last_at + (p.period*$4::int*interval '1 day')
  FROM (
    SELECT e.world_id, e.contact_id, s.last_at,
      floor(extract(epoch FROM now()-s.last_at)/($4::int*86400))::int AS periods
    FROM employment_records e
    CROSS JOIN LATERAL (SELECT greatest(e.hired_at,
        (SELECT max(o.created_at) FROM messages o WHERE o.user_id=e.user_id AND o.contact_id=e.contact_id AND o.direction='outgoing'),
        (SELECT max(c.started_at) FROM calls c WHERE c.user_id=e.user_id AND c.contact_id=e.contact_id AND c.status='completed')) AS last_at) s
    WHERE e.user_id=$1 AND e.status='active'
  ) n
  -- One event per fortnight of silence, each dated when that fortnight ended.
  CROSS JOIN LATERAL generate_series(1, n.periods) AS p(period)
  WHERE n.periods >= 1 AND n.last_at + (p.period*$4::int*interval '1 day') > now()-($2::int*interval '1 day')
)
SELECT * FROM candidates c
WHERE c.contact_id IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM relationship_outcomes r WHERE r.user_id=$1 AND r.source_key=c.source_key)
ORDER BY c.occurred_at
LIMIT $5`;

/** Applies one event. Returns true when it was recorded. */
async function applyEvent(userId, event) {
  return transaction(async q => {
    // Locked, so two passes never apply changes to the same person from stale figures.
    // The person's own world is used: older event rows may not carry one.
    const [person] = await q(
      'SELECT id,world_id,trust,respect,tension,loyalty,reputation FROM contacts WHERE id=$1 AND user_id=$2 FOR UPDATE',
      [event.contact_id, userId]
    );
    if (!person) return false;
    const sameDay = await q(
      `SELECT before_state,after_state FROM relationship_outcomes
       WHERE user_id=$1 AND contact_id=$2 AND coalesce(occurred_at,created_at)::date=$3::timestamptz::date`,
      [userId, person.id, event.occurred_at]
    );
    const result = standingAfter(person, event.kind, netChange(sameDay));
    if (!result) return false;
    // Recorded even when the daily limit absorbed it, so it is never considered again.
    const [row] = await q(
      `INSERT INTO relationship_outcomes(id,user_id,world_id,contact_id,source_key,reason,before_state,after_state,occurred_at)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT(user_id,source_key) DO NOTHING RETURNING id`,
      [uid(), userId, person.world_id, person.id, event.source_key, event.reason,
        JSON.stringify(result.before), JSON.stringify(result.after), event.occurred_at]
    );
    if (!row) return false;
    if (!changedNothing(result.applied)) {
      const a = result.after;
      await q('UPDATE contacts SET trust=$1,respect=$2,tension=$3,loyalty=$4,reputation=$5 WHERE id=$6 AND user_id=$7',
        [a.trust, a.respect, a.tension, a.loyalty, a.reputation, person.id, userId]);
    }
    return true;
  });
}

/** The world engine stage. Returns how many events were applied. */
export async function processChairmanStanding(userId) {
  const events = await sql(CANDIDATES_SQL,
    [userId, LOOKBACK_DAYS, IGNORED_AFTER_HOURS, NEGLECT_DAYS, EVENTS_PER_PASS, MISSED_CALLS_COUNT]
  ).catch(error => {
    if (error.code === '42703') return []; // occurred_at not migrated yet
    throw error;
  });
  let applied = 0;
  for (const event of events) if (await applyEvent(userId, event)) applied++;
  return applied;
}
