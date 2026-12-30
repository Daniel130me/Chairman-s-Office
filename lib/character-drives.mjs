// World engine stage: the game-style "brain" of the Chairman's employees
// (docs/game-style-decision-layer.md, stage 2).
//
// Every pass, plain code works out each employee's drives from what has actually
// happened to them (lib/character-drives-rules.mjs). When one option clears its bar,
// the person is handed to the AI to decide and speak as themselves, through the
// pipelines that already exist:
//   raise-concern, ask-for-raise -> an agency decision (may message or call the
//                                   Chairman, consult a colleague, or do nothing)
//   look-elsewhere               -> a quiet call with an outside recruiter or rival
//   resign                       -> an HR resignation case (they decide stay or notice)
// No AI is called by this stage itself; quiet employees cost nothing.

import {sql, one, uid, transaction} from '../backend/src/db.mjs';
import {enqueueAgencyDecision} from './character-agency.mjs';
import {startColleagueCall} from './colleague-calls.mjs';
import {isWorldNight} from './world-rhythm.mjs';
import {computeDrives, chooseAction, ACTION_GUIDANCE} from './character-drives-rules.mjs';
import {MISSED_CALLS_COUNT} from './call-reliability.mjs';

/** Drive actions started per engine pass, so reactions arrive one at a time. */
const ACTIONS_PER_PASS = 1;
/** Kept per person so cooldowns and the escalation ladder can be applied. */
const HISTORY_LENGTH = 10;

// Everything the rules need, for every active employee, in one round trip.
const FACTS_SQL = `
SELECT e.id employment_id, e.contact_id, e.company_id, e.job_title, e.annual_salary, e.hired_at,
  p.name, p.title, p.temperament, p.agenda, p.loyalty, p.tension, p.ambition, co.name company_name,
  (SELECT count(*)::int FROM invites i WHERE i.user_id=e.user_id AND i.contact_id=e.contact_id
     AND (i.status='declined' OR (i.status='missed' AND $3::boolean)) AND i.created_at>now()-interval '14 days') missed_calls,
  (SELECT count(*)::int FROM messages m WHERE m.user_id=e.user_id AND m.contact_id=e.contact_id
     AND m.direction='outgoing' AND m.created_at>now()-interval '14 days')
  + (SELECT count(*)::int FROM calls c WHERE c.user_id=e.user_id AND c.contact_id=e.contact_id
     AND c.status='completed' AND c.started_at>now()-interval '14 days') engagement,
  (SELECT count(*)::int FROM business_tasks t WHERE t.user_id=e.user_id AND t.assignee_id=e.contact_id
     AND t.status='assigned' AND t.created_at<now()-interval '7 days') aging_tasks,
  (SELECT count(*)::int FROM business_tasks t WHERE t.user_id=e.user_id AND t.assignee_id=e.contact_id
     AND t.status='completed' AND t.completed_at>now()-interval '30 days') completed_tasks,
  (SELECT count(*)::int FROM chairman_handoffs h WHERE h.user_id=e.user_id AND h.assignee_id=e.contact_id
     AND h.status='open' AND h.kind<>'callback') open_handoffs,
  (SELECT count(*)::int FROM action_requests a WHERE a.user_id=e.user_id AND a.requested_by_contact_id=e.contact_id
     AND a.status='rejected' AND a.decided_at>now()-interval '30 days') rejected,
  (SELECT count(*)::int FROM action_requests a WHERE a.user_id=e.user_id AND a.requested_by_contact_id=e.contact_id
     AND a.status IN ('approved','executing','executed') AND a.decided_at>now()-interval '30 days') approved,
  s.history, s.last_action_at
FROM employment_records e
JOIN contacts p ON p.id=e.contact_id AND p.user_id=e.user_id AND p.kind='internal'
JOIN companies co ON co.id=e.company_id AND co.user_id=e.user_id AND co.disposed_at IS NULL
LEFT JOIN character_drive_state s ON s.contact_id=e.contact_id AND s.user_id=e.user_id
WHERE e.user_id=$1 AND e.world_id=$2 AND e.status='active'
  AND NOT EXISTS(SELECT 1 FROM hr_cases r WHERE r.user_id=e.user_id AND r.employment_id=e.id
    AND r.kind='resignation' AND r.status IN ('pending','ready'))`;

const median = values => {
  const sorted = values.filter(v => v > 0).sort((a, b) => a - b);
  if (!sorted.length) return 0;
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};

/** The world engine stage. Returns the number of drive actions started. */
export async function processCharacterDrives(userId) {
  const world = await one('SELECT id,timezone FROM worlds WHERE user_id=$1', [userId]);
  if (!world) return 0;
  const settings = await one('SELECT quiet_enabled,quiet_start,quiet_end FROM settings WHERE user_id=$1', [userId]);
  // Moods are recounted at any hour, so the contact card is always current. Acting on
  // them waits for daytime: people do not quit or confront their boss in their sleep.
  const night = isWorldNight({timezone: world.timezone, settings});

  // $3: missed calls count only once calls are dependable (lib/call-reliability.mjs); declined calls always do.
  const rows = await sql(FACTS_SQL, [userId, world.id, MISSED_CALLS_COUNT]).catch(error => {
    if (error.code === '42P01') return []; // drive table not migrated yet
    throw error;
  });
  const peerMedianSalary = median(rows.map(r => Number(r.annual_salary)));
  const now = Date.now();

  const candidates = [];
  for (const row of rows) {
    const drives = computeDrives({
      tension: row.tension, loyalty: row.loyalty, ambition: row.ambition,
      missedCalls: row.missed_calls, rejected: row.rejected, approved: row.approved,
      agingTasks: row.aging_tasks, openHandoffs: row.open_handoffs, engagement: row.engagement,
      salary: Number(row.annual_salary), peerMedianSalary
    });
    const history = Array.isArray(row.history) ? row.history : [];
    await saveDrives(userId, world.id, row.contact_id, drives);
    if (night) continue;
    const choice = chooseAction({drives, contactId: row.contact_id, hiredAt: row.hired_at, history, now});
    if (choice) candidates.push({row, drives, choice, history});
  }
  // The most pressing reaction first.
  candidates.sort((a, b) => b.choice.score - a.choice.score);
  let started = 0;
  for (const candidate of candidates.slice(0, ACTIONS_PER_PASS)) {
    if (await startDriveAction(userId, world.id, candidate)) started++;
  }
  return started;
}

async function saveDrives(userId, worldId, contactId, drives) {
  await sql(
    `INSERT INTO character_drive_state(contact_id,user_id,world_id,frustration,loyalty,stress,ambition,causes,computed_at)
     VALUES($1,$2,$3,$4,$5,$6,$7,$8,now())
     ON CONFLICT(contact_id) DO UPDATE SET frustration=excluded.frustration,loyalty=excluded.loyalty,stress=excluded.stress,
       ambition=excluded.ambition,causes=excluded.causes,computed_at=now()`,
    [contactId, userId, worldId, drives.frustration, drives.loyalty, drives.stress, drives.ambition, JSON.stringify(drives.causes)]
  );
}

/** Hands the chosen option to the AI-backed pipeline that fits it. */
async function startDriveAction(userId, worldId, {row, drives, choice, history}) {
  const key = 'pressure:' + row.contact_id + ':' + choice.action + ':' + new Date().toISOString().slice(0, 10);
  const pressures = drives.causes;
  let started = false;
  try {
    if (choice.action === 'resign') {
      started = await openResignationCase(userId, worldId, row, drives, key);
    } else if (choice.action === 'look-elsewhere') {
      started = await exploreOutside(userId, worldId, row, key);
    } else {
      started = Boolean(await transaction(q => enqueueAgencyDecision(q, {
        userId, worldId, contactId: row.contact_id, companyId: null, sourceType: 'personal-pressure', sourceId: key,
        evidence: {
          pressure: choice.action,
          whatYouAreWeighing: ACTION_GUIDANCE[choice.action],
          whatHasBeenHappening: pressures,
          howYouFeel: {frustration: drives.frustration, loyalty: drives.loyalty, stress: drives.stress, ambition: drives.ambition}
        }
      })));
    }
  } catch (error) {
    console.warn('[Drives] action not started', choice.action, error.code || error.name);
  }
  if (!started) return false;
  const entry = {action: choice.action, at: new Date().toISOString(), score: choice.score};
  await sql(
    `UPDATE character_drive_state SET last_action=$3,last_action_at=now(),history=$4 WHERE contact_id=$1 AND user_id=$2`,
    [row.contact_id, userId, choice.action, JSON.stringify([entry, ...history].slice(0, HISTORY_LENGTH))]
  );
  return true;
}

/** A quiet call to someone outside: a recruiter first, otherwise a rival or competitor. */
async function exploreOutside(userId, worldId, row, key) {
  const outsider = await one(
    `SELECT name FROM contacts WHERE user_id=$1 AND world_id=$2 AND kind IN ('adviser','rival','competitor')
     ORDER BY CASE WHEN title ILIKE '%partner%' OR company ILIKE '%search%' THEN 0 WHEN kind='adviser' THEN 1 ELSE 2 END, random() LIMIT 1`,
    [userId, worldId]
  );
  if (!outsider) return false;
  await startColleagueCall({
    userId, worldId, callerId: row.contact_id, recipientLabel: outsider.name,
    reason: 'Quietly and confidentially exploring what options might be out there for someone in my position. Not for the Chairman’s ears.',
    reportToChairman: false, operationKey: key
  });
  return true;
}

/**
 * Opens a resignation case. The existing HR stage then has the AI decide, as the
 * employee, whether to stay or hand in notice, and writes it in their voice.
 */
async function openResignationCase(userId, worldId, row, drives, key) {
  const [created] = await sql(
    `INSERT INTO hr_cases(id,user_id,world_id,company_id,employment_id,actor_id,kind,title,evidence,source_key)
     VALUES($1,$2,$3,$4,$5,$6,'resignation',$7,$8,$9) ON CONFLICT(user_id,source_key) DO NOTHING RETURNING id`,
    [uid(), userId, worldId, row.company_id, row.employment_id, row.contact_id, 'Career decision · ' + row.name,
      JSON.stringify({
        employee_name: row.name, job_title: row.job_title, annual_salary: row.annual_salary, company_name: row.company_name,
        completed_tasks: row.completed_tasks, aging_tasks: row.aging_tasks, agenda: row.agenda, temperament: row.temperament,
        pressures: drives.causes, howYouFeel: {frustration: drives.frustration, loyalty: drives.loyalty, stress: drives.stress}
      }), key]
  );
  return Boolean(created);
}
