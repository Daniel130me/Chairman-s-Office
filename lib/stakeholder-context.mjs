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

/** The rules that go with those facts. */
export const STAKEHOLDER_CONTEXT_RULES =
  'Facts about your contact with the Chairman: chairman_has_written says whether he has ever written to you. ' +
  'If he has not, your message is a fresh one from you: never thank him for reaching out, never reply to something he did not say, ' +
  'and never title it as a reply. Your own_conversations are your dealings with his people: if something is already settled there ' +
  '(for example a meeting booked with one of them), do not ask him for it again; refer to it if useful, or choose defer.';
