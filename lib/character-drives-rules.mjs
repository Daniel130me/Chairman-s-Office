// Game-style drives for the Chairman's employees (docs/game-style-decision-layer.md,
// stage 2). Plain rules turn what has happened to a person into numbers, and the
// numbers into one option worth acting on. No AI here: the chosen option wakes the AI,
// which decides as the character (they may still choose to do nothing) and writes
// every word. Pure, so every rule is unit-tested.

import {createHash} from 'node:crypto';

const clamp = n => Math.max(0, Math.min(100, Math.round(n)));
const capped = (n, max) => Math.min(Math.max(0, Number(n) || 0), max);

/**
 * How much each thing that happens moves a drive. Caps stop one runaway cause from
 * dominating. These are the tuning knobs of the whole layer.
 */
export const DRIVE_WEIGHTS = Object.freeze({
  tensionBase: 0.4,            // share of their standing tension with the Chairman
  missedCall: 8, missedCallCap: 6,          // calls of theirs he missed or declined (14 days)
  rejectedProposal: 10, rejectedCap: 3,     // their proposals he turned down (30 days)
  agingTask: 4, agingTaskCap: 5,            // assigned work overdue past 7 days
  openHandoff: 3, openHandoffCap: 4,        // work he handed them not yet reported
  approvedProposal: 5, approvedCap: 3,      // proposals he backed (30 days)
  engagement: 3, engagementCap: 5,          // his messages to them and calls he took (14 days)
  neglect: 8,                               // two weeks without a word from him at all
  loyaltyErosion: 0.5,                      // loyalty lost per frustration point above 40
  underpaidGap: 0.1,                        // salary this far below the peer median counts as underpaid
  underpaidAmbition: 15
});

/** Options, the score each needs, and the order they escalate in. */
export const DRIVE_OPTIONS = Object.freeze({
  'raise-concern': {threshold: 45},
  'ask-for-raise': {threshold: 70},
  'look-elsewhere': {threshold: 60},
  resign: {threshold: 72}
});

/** Escalation order, mildest first. */
const SEVERITY = ['raise-concern', 'ask-for-raise', 'look-elsewhere', 'resign'];

/** At most one action per person this often, and the same action not again this soon. */
export const ACTION_COOLDOWN_DAYS = 3;
export const SAME_ACTION_COOLDOWN_DAYS = 14;
/** Resigning needs warning signs (a concern raised or a quiet look elsewhere) this recently. */
export const RESIGN_WARNING_WINDOW_DAYS = 45;
/** Nobody quits in their first month. */
export const MIN_TENURE_DAYS = 30;
/** Small per-person, per-day variation so people do not all react identically. */
export const JITTER = 5;

const DAY_MS = 86400 * 1000;

/**
 * Drives (0-100) and the human-readable causes behind them.
 * facts: {tension, loyalty, ambition, missedCalls, rejected, approved, agingTasks,
 *         openHandoffs, engagement, salary, peerMedianSalary}
 */
export function computeDrives(facts) {
  const w = DRIVE_WEIGHTS;
  const causes = [];
  const note = (condition, text) => { if (condition) causes.push(text); };

  const missed = capped(facts.missedCalls, w.missedCallCap);
  const rejected = capped(facts.rejected, w.rejectedCap);
  const aging = capped(facts.agingTasks, w.agingTaskCap);
  const handoffs = capped(facts.openHandoffs, w.openHandoffCap);
  const approved = capped(facts.approved, w.approvedCap);
  const engagement = capped(facts.engagement, w.engagementCap);

  const frustration = clamp(
    (Number(facts.tension) || 0) * w.tensionBase
    + missed * w.missedCall + rejected * w.rejectedProposal + aging * w.agingTask + handoffs * w.openHandoff
    - approved * w.approvedProposal - engagement * w.engagement
    + (engagement === 0 ? w.neglect : 0)
  );
  const loyalty = clamp(
    (Number(facts.loyalty) || 50) - Math.max(0, frustration - 40) * w.loyaltyErosion
    + approved * 4 + engagement * 2
  );
  const stress = clamp(15 + aging * 7 + handoffs * 6);
  const salary = Number(facts.salary) || 0, median = Number(facts.peerMedianSalary) || 0;
  const underpaid = salary > 0 && median > 0 && salary < median * (1 - w.underpaidGap);
  const ambition = clamp((Number(facts.ambition) || 50) * 0.8 + (underpaid ? w.underpaidAmbition : 0));

  note(missed > 0, `the Chairman has missed or declined ${facts.missedCalls} of their calls in the last two weeks`);
  note(rejected > 0, `${facts.rejected} of their proposals were turned down this month`);
  note(aging > 0, `${facts.agingTasks} assigned pieces of work are more than a week overdue`);
  note(handoffs > 0, `they are carrying ${facts.openHandoffs} piece(s) of work the Chairman handed them`);
  note(approved > 0, `the Chairman backed ${facts.approved} of their proposals this month`);
  note(engagement === 0, 'the Chairman has not messaged them or taken their calls in two weeks');
  note(underpaid, 'they are paid noticeably less than their peers');
  return {frustration, loyalty, stress, ambition, underpaid, causes};
}

/** Raw scores per option, before thresholds and rules. */
export function scoreOptions(drives) {
  const disaffection = (drives.frustration + (100 - drives.loyalty)) / 2;
  return {
    'raise-concern': drives.frustration,
    'ask-for-raise': drives.ambition * 0.7 + (drives.underpaid ? 25 : 0) + Math.max(0, drives.loyalty - 50) * 0.2,
    'look-elsewhere': disaffection,
    resign: disaffection
  };
}

/** Deterministic variation in [-JITTER, JITTER] for one person on one day. */
export function jitterFor(contactId, now = Date.now()) {
  const day = new Date(now).toISOString().slice(0, 10);
  const byte = createHash('sha256').update(String(contactId) + ':' + day).digest()[0];
  return Math.round((byte / 255) * 2 * JITTER - JITTER);
}

const daysSince = (date, now) => (date ? (now - new Date(date).getTime()) / DAY_MS : Infinity);

/**
 * The one option worth acting on now, or null.
 * history: [{action, at}] of this person's past drive actions, newest first.
 */
export function chooseAction({drives, contactId, hiredAt, history = [], now = Date.now()}) {
  const last = history[0];
  if (last && daysSince(last.at, now) < ACTION_COOLDOWN_DAYS) return null;
  const recently = action => history.some(h => h.action === action && daysSince(h.at, now) < SAME_ACTION_COOLDOWN_DAYS);
  const warned = history.some(h => ['raise-concern', 'look-elsewhere'].includes(h.action) && daysSince(h.at, now) < RESIGN_WARNING_WINDOW_DAYS);
  const tenureDays = daysSince(hiredAt, now);
  const jitter = jitterFor(contactId, now);
  const scores = scoreOptions(drives);

  const eligible = Object.entries(DRIVE_OPTIONS)
    .filter(([action]) => !recently(action))
    .filter(([action]) => action !== 'resign' || (warned && tenureDays >= MIN_TENURE_DAYS))
    .filter(([action]) => action !== 'ask-for-raise' || drives.underpaid || drives.ambition >= 75)
    .map(([action, {threshold}]) => ({action, score: Math.round(scores[action] + jitter), margin: scores[action] + jitter - threshold}))
    .filter(option => option.margin >= 0);
  if (!eligible.length) return null;
  // People escalate: the most serious step they are ready for comes first (someone
  // who has already complained and looked elsewhere does not just complain again);
  // between equally serious options the stronger pull wins.
  eligible.sort((a, b) => SEVERITY.indexOf(b.action) - SEVERITY.indexOf(a.action) || b.margin - a.margin);
  return {action: eligible[0].action, score: eligible[0].score};
}

/** What the person is weighing, given to the AI deciding as them. */
export const ACTION_GUIDANCE = Object.freeze({
  'raise-concern': 'You are frustrated enough that you are considering raising it frankly with the Chairman. Decide for yourself: say it (escalate to the Chairman), talk it through with a colleague first, or let it go for now.',
  'ask-for-raise': 'You are weighing whether to ask the Chairman for a pay rise or a bigger role. Decide for yourself whether and how to ask, or to hold off.',
  'look-elsewhere': 'You are unhappy enough to quietly explore options outside the company.',
  resign: 'You are seriously weighing whether to resign.'
});
