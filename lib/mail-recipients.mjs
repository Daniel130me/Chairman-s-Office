// Cc and Bcc on the Chairman's emails, the way business email really works.
//
//  - To:  the person the email is for. They reply, to everyone on Cc (reply all).
//  - Cc:  copied openly. Everyone on the email sees who was copied. They get a copy and
//         remember it, but only reply when the email asks them something by name.
//  - Bcc: a silent copy. Nobody else learns they received it; they never reply to it.
//
// Each Cc or Bcc person gets a copy in their own thread (messages.copy_of_message_id),
// marked with mail_role and whether a reply is expected, so the late-reply engine only
// answers copies that ask for an answer. Pure helpers, so tested.

/** The most people an email may copy, openly and blind. */
export const MAX_CC = 5, MAX_BCC = 5;

/**
 * Cleans the Cc and Bcc lists: known contacts only, no duplicates, nobody who is already
 * the To person, and nobody on both lists (open Cc wins). Throws a plain-language error
 * when a list is too long.
 */
export function cleanRecipients({to, cc = [], bcc = []}, knownIds) {
  const known = new Set(knownIds);
  const tidy = list => [...new Set((Array.isArray(list) ? list : []).map(String))].filter(id => known.has(id) && id !== String(to));
  const ccIds = tidy(cc), bccIds = tidy(bcc).filter(id => !ccIds.includes(id));
  if (ccIds.length > MAX_CC) throw Object.assign(new Error(`You can copy up to ${MAX_CC} people in Cc.`), {status: 400, expose: true});
  if (bccIds.length > MAX_BCC) throw Object.assign(new Error(`You can copy up to ${MAX_BCC} people in Bcc.`), {status: 400, expose: true});
  return {cc: ccIds, bcc: bccIds};
}

/**
 * Whether an email speaks to this person by name: their full name, or their first name
 * when no one else on the email shares it ("Daniel, can you check the figures?").
 */
export function addressedByName(body, person, everyone = []) {
  const text = String(body || '');
  const has = word => new RegExp('\\b' + word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b', 'i').test(text);
  const name = String(person?.name || '').trim();
  if (!name) return false;
  if (has(name)) return true;
  const first = name.split(/\s+/)[0];
  const shared = everyone.some(p => p.id !== person.id && String(p.name || '').split(/\s+/)[0].toLowerCase() === first.toLowerCase());
  return first.length > 2 && !shared && has(first);
}

/** Who a reply goes to besides the Chairman (reply all). Bcc people are never included. */
export function replyAllCc({replierId, toId, ccIds = []}) {
  return [...new Set([toId, ...ccIds].map(String))].filter(id => id && id !== String(replierId));
}

/**
 * What the person answering knows about the other recipients, for their prompt.
 * role: 'to' (the email was for them) or 'cc' (they were copied and asked by name).
 */
export function mailNote({role, toName = '', ccNames = []}) {
  if (role === 'cc') {
    const others = ccNames.length ? ' Also copied: ' + ccNames.join(', ') + '.' : '';
    return ` You were copied (Cc) on the Chairman's email to ${toName}.${others} He asked you something directly, so reply to all: ${toName} and everyone copied will read your answer. Keep to your own part.`;
  }
  if (!ccNames.length) return '';
  return ' This email was copied (Cc) to: ' + ccNames.join(', ') + '. Reply to all: they will read your answer, so write with them in mind.';
}

/** The header line a mail client shows for an email: "To: … · Cc: … · Bcc: …". */
export function recipientLine({toName = '', ccNames = [], bccNames = []}) {
  return [toName && 'To: ' + toName, ccNames.length && 'Cc: ' + ccNames.join(', '), bccNames.length && 'Bcc: ' + bccNames.join(', ')]
    .filter(Boolean).join(' · ');
}

/** "Fwd: subject", without stacking "Fwd: Fwd:" or keeping a "Re:". */
export function forwardSubject(subject) {
  const base = String(subject || 'No subject').replace(/^((re|fwd?)\s*:\s*)+/i, '').trim() || 'No subject';
  return 'Fwd: ' + base;
}

/** A forwarded email's body: the note, then the original as mail clients quote it. */
export function forwardBody({note = '', fromName = '', sentAt = '', subject = '', body = ''}) {
  return [String(note).trim(), '', '---------- Forwarded message ----------', 'From: ' + fromName, sentAt ? 'Date: ' + sentAt : null,
    'Subject: ' + (subject || 'No subject'), '', String(body).trim()].filter(line => line !== null).join('\n').trim();
}

/** The subject a thread is grouped by: without any "Re:" or "Fwd:" in front, case ignored. */
export function threadSubject(subject) {
  return String(subject || '').replace(/^((re|fwd?)\s*:\s*)+/i, '').trim().toLowerCase();
}

/** The most documents one email may attach, and how much of each the recipient reads in their prompt. */
export const MAX_ATTACHMENTS = 3, ATTACHMENT_PROMPT_CHARS = 1500;

/** What the recipient reads of the attached documents: title and the opening of each. */
export function attachmentNote(documents = []) {
  if (!documents.length) return '';
  const parts = documents.slice(0, MAX_ATTACHMENTS).map(d => `"${d.title}": ${String(d.body || '').replace(/\s+/g, ' ').trim().slice(0, ATTACHMENT_PROMPT_CHARS)}`);
  return ' Attached to the email (you have read these): ' + parts.join(' | ') + '.';
}
