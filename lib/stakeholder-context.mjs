// What an outside stakeholder knows when deciding whether to write to the Chairman.
//
// Two gaps made stakeholders write nonsense:
//   - They never saw their own conversations with the Chairman's people, so a regulator
//     who had already booked a meeting with the General Counsel asked the Chairman for
//     slots again.
//   - Nothing said plainly whether the Chairman had ever written back, so a fresh message
//     came out as a reply ("Re: …", "Thanks for reaching out").
// These helpers state both facts. Pure, so tested.

/** Messages and memories of their own a stakeholder sees. */
export const OWN_CONVERSATION_LIMIT = 8, OWN_MEMORY_LIMIT = 6;

/** Whether, and when, the Chairman last wrote to this person, from their message history. */
export function chairmanContact(history = []) {
  const his = history.filter(m => m.direction === 'outgoing');
  const last = his.reduce((latest, m) => (!latest || Date.parse(m.created_at) > Date.parse(latest) ? m.created_at : latest), null);
  return {chairman_has_written: his.length > 0, chairman_last_wrote_at: last};
}

/** A fresh message must not look like a reply: drop a leading "Re:" when he never wrote. */
export function messageTitle(title, chairmanHasWritten) {
  const text = String(title || '').trim();
  return chairmanHasWritten ? text : text.replace(/^((re|fwd?)\s*:\s*)+/i, '').trim();
}

// Two more gaps: nobody told them the Chairman's name, so one greeted him as "Samuel";
// and nothing listed their real calls with him, so one apologised for missing "our
// 15:00 call" that never existed. The context now states both, and these checks
// reject a message that gets either wrong.

// Words a greeting may use instead of his name.
const GREETING_TITLES = new Set(['mr', 'mrs', 'ms', 'sir', 'madam', 'chairman', 'chair', 'there', 'all', 'team', 'oga']);

/** The name a message greets ("Hi Samuel," -> "Samuel"), or null when it greets no one by name. */
export function greetedName(message) {
  // The greeting word is matched case-insensitively; the name must still start with a capital.
  const text = String(message || '');
  const greeting = text.match(/^\s*(?:hi|hello|hey|dear|good\s+(?:morning|afternoon|evening))[\s,]+/i);
  const m = greeting && text.slice(greeting[0].length).match(/^([\p{Lu}][\p{L}'’-]*)/u);
  return m ? m[1] : null;
}

/** Whether a message greets someone other than the Chairman (by first name or a title). */
export function greetsSomeoneElse(message, chairmanName) {
  const name = greetedName(message);
  if (!name || !chairmanName) return false;
  const word = name.toLowerCase().replace(/[.'’-]+$/, '');
  if (GREETING_TITLES.has(word)) return false;
  return !String(chairmanName).toLowerCase().split(/\s+/).includes(word);
}

/**
 * Whether the writer speaks of themselves as someone else: their own name mid-message
 * ("so I can lock it in with Ruth") or their own role ("the regulator suggested"), as when
 * they copy another person's account of them. A sign-off name on the last line is fine.
 */
export function speaksOfSelf(message, {name = '', kind = '', title = ''} = {}) {
  const lines = String(message || '').trim().split('\n');
  const body = (lines.length > 1 && lines.at(-1).trim().split(/\s+/).length <= 4 ? lines.slice(0, -1) : lines).join('\n');
  // Full name or first name only: a shared surname (Ruth Mensah, Nadia Mensah) is someone else.
  const words = [String(name).trim(), String(name).trim().split(/\s+/)[0]].filter(w => w.length > 2);
  if (words.some(w => new RegExp('\\b' + w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b', 'i').test(body))) return true;
  const roles = [kind, title].map(r => String(r || '').toLowerCase().trim()).filter(r => r.length > 3);
  return roles.some(r => body.toLowerCase().includes('the ' + r));
}

/** Whether a message speaks of an earlier call or meeting with him. */
export function claimsPastCall(message) {
  return /\b(missed our|our (?:earlier |last |previous |recent )?(?:call|meeting|chat|conversation)|as (?:we )?discussed|following up on our|when we (?:spoke|met)|we spoke)\b/i.test(String(message || ''));
}

/** The rules that go with those facts. */
export const STAKEHOLDER_CONTEXT_RULES =
  'The Chairman is named chairman_name: address him by that name or as Chairman, never by any other name. ' +
  'calls_with_chairman lists every call or meeting you have ever had with him: never mention, apologise for or follow up on one that is not listed. ' +
  'Facts about your contact with the Chairman: chairman_has_written says whether he has ever written to you. ' +
  'If he has not, your message is a fresh one from you: never thank him for reaching out, never reply to something he did not say, ' +
  'and never title it as a reply. Your own_conversations are your dealings with his people: if something is already settled there ' +
  '(for example a meeting booked with one of them), do not ask him for it again; refer to it if useful, or choose defer.';
