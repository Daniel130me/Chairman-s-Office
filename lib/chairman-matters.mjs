// What counts as one of the Chairman's own open matters.
//
// Threads also hold characters' private goals (character_goal_id) and talks they manage
// among themselves (agency_managed). Those belong to the characters. Treating them as his
// matters put 131 private threads into the Chief of Staff's briefing (wasted tokens, and
// how Adewale's to-do reached Amara), triggered urgent calls to the Chairman about them,
// and spent the 45-minute "new development" AI call on them.

/** SQL condition on the threads table (unaliased) for the Chairman's own matters. */
export const CHAIRMAN_MATTERS = 'character_goal_id IS NULL AND NOT agency_managed';

/**
 * What the ringing screen says when someone calls him about one of his matters.
 * His own person asks for his direction on it. When the matter is an outsider's (a rival's
 * move, a supplier's pitch), his Chief of Staff calls, and the outsider is named as the one
 * whose matter it is, never as asking him for anything. Seen live: "needs your direction on
 * a request from Omar Haddad…: Helix launches aggressive AI talent recruitment drive", which
 * made a rival's poaching sound like a request to the Chairman.
 * @param {{caller:{id:string,name:string}, owner?:{id:string,name:string,company?:string}|null, title:string}} input
 */
export function directionCallPreview({caller, owner = null, title}) {
  const matter = String(title || '').trim().replace(/[.!?]+$/, '');
  if (!owner || owner.id === caller.id) return caller.name + ' needs your direction on ' + matter + '.';
  const who = owner.name + (owner.company ? ' of ' + owner.company : '');
  return caller.name + ' wants your view on ' + who + ': ' + matter + '.';
}
