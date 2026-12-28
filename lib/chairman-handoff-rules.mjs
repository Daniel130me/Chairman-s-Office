// Pure rules for Chairman handoffs (see chairman-handoffs-schema.mjs for what a
// handoff is). No database or AI access here, so all of it is unit-tested directly.

/** Days of handoffs a character keeps in view in texts and on calls. */
export const HANDOFF_LOOKBACK_DAYS = 14;
/** Most handoffs listed in one character's context. */
export const MAX_HANDOFFS_IN_CONTEXT = 8;
/** Report attempts before a handoff is marked failed. */
export const MAX_HANDOFF_ATTEMPTS = 5;
/**
 * Minutes before the assignee reports back when the Chairman names no time.
 * Long enough to read as real work, short enough that "get back to me" feels prompt.
 * A referral also waits for the conversation with the outside party first.
 */
export const DEFAULT_REPORT_MINUTES = Object.freeze({work: 3, referral: 2});
/** Longest report delay accepted (one day). */
export const MAX_REPORT_MINUTES = 24 * 60;
/** How long a report waits for its colleague conversation before going ahead anyway. */
export const MAX_CONVERSATION_WAIT_MINUTES = 120;

const MAX_INSTRUCTION_LENGTH = 500;
const MAX_REPORT_LENGTH = 1500;

// Words that suggest the Chairman is handing work to someone. Only a prefilter that
// saves an AI call on ordinary chat; the AI parser makes the actual decision.
const HANDOFF_CUES = new RegExp([
  'handle', 'work on', 'look into', 'take care of', 'deal with', 'sort (?:it|this|that) out',
  'follow up', 'get back to me', 'report back', 'come back to me', 'update me', 'brief me',
  'keep me (?:posted|updated|informed)', 'talk to', 'speak (?:to|with)', 'meet', 'reach out',
  'contact', 'loop in', 'connect (?:with|him|her|them)', 'introduce', 'refer', 'pass (?:it|this|that) (?:on|to)',
  'forward', 'assign', 'delegate', 'have \\w+', 'ask \\w+ to', 'tell \\w+ to', 'get \\w+ to', 'let \\w+ (?:handle|know)',
  // Standing orders: lasting rules rather than one-off work.
  'whenever', 'every time', 'any ?time', 'from now on', 'going forward', 'in future', 'always', 'never', 'stop'
].map(cue => '\\b' + cue + '\\b').join('|'), 'i');

// Words that make a message a lasting rule rather than a one-off request. Strong
// enough that a missing or "callback" reading from the AI must not lose the rule.
const FUTURE_RULE_CUES = /\b(from now on|going forward|whenever|every time|any ?time you|in (?:the )?future)\b/i;

/** True when a message clearly sets a rule for the future. */
export function setsFutureRule(text) {
  return FUTURE_RULE_CUES.test(String(text || ''));
}

/** True when a message might hand work to someone and is worth parsing. */
export function mayContainHandoff(text) {
  return HANDOFF_CUES.test(String(text || ''));
}

const clean = (value, max) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

/**
 * Validates the AI parser's reading of one Chairman message.
 * Returns null when the output is unusable, so ask() tries the next provider.
 *   action: 'none' | 'work' | 'referral' | 'callback' | 'standing'
 *   (standing: a lasting rule for one person; task holds the rule)
 *   assignee: a name or role from the directory, or 'you' for the person being messaged
 *   counterpart: an outside person to deal with ('this-contact' for the person messaged), or ''
 */
export function parseHandoffIntent(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const action = String(raw.action || '').toLowerCase();
  if (!['none', 'work', 'referral', 'callback', 'standing'].includes(action)) return null;
  if (action === 'none' || action === 'callback') return {action};
  const assignee = clean(raw.assignee, 120);
  const task = clean(raw.task, MAX_INSTRUCTION_LENGTH);
  if (!assignee || task.length < 3) return null;
  if (action === 'standing') return {action, assignee, counterpart: '', task, reportBack: false, reportInMinutes: null};
  const counterpart = action === 'referral' ? clean(raw.counterpart, 120) : '';
  if (action === 'referral' && !counterpart) return null;
  const minutes = Number(raw.reportInMinutes);
  return {
    action,
    assignee,
    counterpart,
    task,
    reportBack: raw.reportBack !== false,
    reportInMinutes: Number.isFinite(minutes) && minutes > 0 ? Math.min(Math.round(minutes), MAX_REPORT_MINUTES) : null
  };
}

/** Words that mean "the person I am messaging" rather than a named colleague. */
export function isSelfReference(label) {
  return /^(you|yourself|self|me\?|this person|this-contact)$/i.test(String(label || '').trim());
}

/** Minutes until the assignee reports back. */
export function reportDelayMinutes(kind, requested) {
  const minutes = Number(requested);
  if (Number.isFinite(minutes) && minutes > 0) return Math.min(Math.round(minutes), MAX_REPORT_MINUTES);
  return DEFAULT_REPORT_MINUTES[kind] ?? DEFAULT_REPORT_MINUTES.work;
}

/** Validates the assignee's report. Returns null when unusable. */
export function parseHandoffReport(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const report = clean(raw.report, MAX_REPORT_LENGTH);
  if (report.length < 20) return null;
  return {report, callChairman: raw.callChairman !== false};
}

/** "just now", "25 minutes ago", "3 hours ago", "2 days ago". */
export function ageLabel(date, now = Date.now()) {
  const minutes = Math.max(0, Math.round((now - new Date(date).getTime()) / 60000));
  if (minutes < 2) return 'just now';
  if (minutes < 60) return minutes + ' minutes ago';
  const hours = Math.round(minutes / 60);
  if (hours < 24) return hours + (hours === 1 ? ' hour ago' : ' hours ago');
  const days = Math.round(hours / 24);
  return days + (days === 1 ? ' day ago' : ' days ago');
}

const person = (name, title) => (title ? name + ' (' + title + ')' : name);

/**
 * One handoff as the given character knows it, written in the second person for
 * their prompt. `h` carries the joined names (assignee_name, relayer_name, ...).
 */
export function describeHandoffFor(h, contactId, now = Date.now()) {
  const when = '[' + ageLabel(h.created_at, now) + ']';
  const assignee = person(h.assignee_name, h.assignee_title);
  const counterpart = h.counterpart_name ? person(h.counterpart_name, h.counterpart_company) : '';
  const reported = h.status === 'reported';
  const reportText = reported && h.report ? ' What was reported: "' + clean(h.report, 300) + '"' : '';

  if (h.assignee_id === contactId) {
    const via = h.relayer_name ? ' (passed on by ' + h.relayer_name + ')' : '';
    if (h.kind === 'callback') return when + ' The Chairman asked you' + via + ' to call him. Reason given: ' + h.instruction;
    const withWhom = counterpart ? ' This involves ' + counterpart + ', and you are to speak with them.' : '';
    const status = reported ? ' You have already reported back to him.' + reportText
      : h.status === 'failed' ? ' You have not managed to report back on this yet.'
      : h.report_back ? ' You still owe him a report back on this.' : '';
    return when + ' The Chairman gave you this to handle' + via + ': ' + h.instruction + '.' + withWhom + status;
  }
  if (h.relayed_by_id === contactId) {
    if (h.kind === 'callback') return when + ' You asked ' + assignee + ' to call the Chairman. Reason: ' + h.instruction;
    const status = reported ? ' ' + h.assignee_name + ' has reported back to the Chairman.' + reportText
      : ' ' + h.assignee_name + ' has not reported back yet.';
    return when + ' You passed the Chairman’s instruction to ' + assignee + ': ' + h.instruction + '.' + status;
  }
  if (h.counterpart_id === contactId) {
    const status = reported ? ' ' + h.assignee_name + ' has since reported to the Chairman.' : '';
    return when + ' The Chairman referred you to ' + assignee + ' about: ' + h.instruction + '. They are your point of contact on it.' + status;
  }
  return '';
}

/**
 * The block added to a character's prompt. Handoffs are shared work records, not
 * private memories: everyone they name may know them.
 */
export function handoffContextText(rows, contactId, now = Date.now()) {
  const lines = (rows || []).map(h => describeHandoffFor(h, contactId, now)).filter(Boolean);
  if (!lines.length) return '';
  return 'Instructions from the Chairman that involve you (authoritative records of what was asked and passed on; rely on them, '
    + 'and never say you know nothing about one of these): ' + lines.join(' | ');
}

/**
 * The note given to the character replying to the Chairman's message once a handoff
 * is recorded, so the reply confirms exactly what happened and nothing more.
 */
export function handoffConfirmationNote({kind, assignee, counterpart, contactId, reportBack}) {
  const toSelf = assignee.id === contactId;
  const speakingToCounterpart = counterpart && counterpart.id === contactId;
  let recorded;
  if (speakingToCounterpart) {
    recorded = 'The Chairman has referred you to ' + person(assignee.name, assignee.title)
      + ', who will be in touch with you shortly about it.';
  } else if (toSelf) {
    recorded = 'This is now yours to handle' + (counterpart ? ', including speaking with ' + counterpart.name : '')
      + (reportBack ? ', and you will report back to the Chairman with what you find.' : '.');
  } else {
    recorded = 'You have passed this to ' + person(assignee.name, assignee.title)
      + (counterpart ? ', who will speak with ' + counterpart.name : '')
      + (reportBack ? ' and will report back to the Chairman directly.' : '.');
  }
  return 'Recorded just now (authoritative): ' + recorded
    + ' Acknowledge it naturally and briefly in your own words. Do not claim it is already done, and do not promise a specific time.';
}
