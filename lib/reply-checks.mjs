// Runs a character's reply past a flat list of checks, with at most one rewrite.
//
// Each check names one rule a reply can break (a wrong date, a pasted last text, an empty
// promise, a call claimed as booked). Before this runner the checks were nested, so each
// one regenerated everything inside it and the reply code read as four wrappers deep.
// Now the reply is generated once, fixed in place where a reader would fix it, and written
// again at most once, with every broken rule named in the same note.
//
// A check is {name, problem(text) => retry note or null, hard?, repair?(text) => text or null}.
//   hard: a reply that still breaks the rule after the rewrite is withheld (no message beats
//         a wrong date); a soft rule's rewrite is kept anyway, since a reply beats none.
//   repair: an in-place fix tried before any rewrite (a weekday slip with one clear answer).
// Pure apart from generate, so tested.

/**
 * @param {(note:string)=>Promise<any>} generate  called with '' first, then with the joined retry notes
 * @param {Array<{name:string, problem:(text:string)=>string|null, hard?:boolean, repair?:(text:string)=>string|null}>} checks
 * @param {{textOf?:(reply:any)=>string, withText?:(reply:any, text:string)=>any}} [options]  for replies that are objects
 * @returns {Promise<any>} the reply to send, or null when a hard rule is still broken
 */
export async function runReplyChecks(generate, checks, {textOf = reply => reply, withText = (reply, text) => text} = {}) {
  const first = await generate('');
  if (!first) return first;

  // Fixed in place first, as a reader would fix a slip, so no rewrite is needed for it.
  let current = first;
  for (const check of checks) {
    const fixed = check.repair?.(textOf(current));
    if (fixed) {
      console.warn('[Reply] corrected in place:', check.name);
      current = withText(current, fixed);
    }
  }

  const broken = checks
    .map(check => ({check, note: check.problem(textOf(current))}))
    .filter(entry => entry.note);
  if (!broken.length) return current;

  console.warn('[Reply] rewritten:', broken.map(entry => entry.check.name).join(', '));
  const second = await generate(broken.map(entry => entry.note).join(''));
  const brokeHardRule = broken.some(entry => entry.check.hard);
  if (!second) return brokeHardRule ? null : current;

  // A hard rule the rewrite breaks: withheld when the first reply broke one too; when only
  // the rewrite broke it, the first reply is the safer of the two.
  const stillHard = checks.filter(check => check.hard && check.problem(textOf(second)));
  if (stillHard.length) {
    if (brokeHardRule) {
      console.warn('[Reply] withheld:', stillHard.map(check => check.name).join(', '));
      return null;
    }
    return current;
  }
  const stillSoft = broken.filter(entry => !entry.check.hard && entry.check.problem(textOf(second)));
  if (stillSoft.length) console.warn('[Reply] kept despite:', stillSoft.map(entry => entry.check.name).join(', '));
  return second;
}
