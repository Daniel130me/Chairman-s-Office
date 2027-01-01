// What counts as one of the Chairman's own open matters.
//
// Threads also hold characters' private goals (character_goal_id) and talks they manage
// among themselves (agency_managed). Those belong to the characters. Treating them as his
// matters put 131 private threads into the Chief of Staff's briefing (wasted tokens, and
// how Adewale's to-do reached Amara), triggered urgent calls to the Chairman about them,
// and spent the 45-minute "new development" AI call on them.

/** SQL condition on the threads table (unaliased) for the Chairman's own matters. */
export const CHAIRMAN_MATTERS = 'character_goal_id IS NULL AND NOT agency_managed';
