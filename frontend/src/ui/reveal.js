// Forms that open from a button further up a long screen (Cancel request, Record
// receipt, ...) appear below the list they act on. This brings such a form into
// view as it appears, so a tap never seems to do nothing.
// Use as a callback ref: <form ref={revealOnMount} ...>. React calls it once with
// the element when it mounts (and with null when it unmounts).
export function revealOnMount(node){
  if(!node||typeof node.scrollIntoView!=='function')return;
  const reduceMotion=typeof window!=='undefined'&&window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  node.scrollIntoView({block:'start',behavior:reduceMotion?'auto':'smooth'});
}
