// Small touches that make the web app behave like the phone it shows.

// A short, light tick, like a phone's touch feedback. Only phones whose browser
// exposes the Vibration API (Chrome and Samsung Internet on Android) feel it;
// elsewhere it does nothing. Non-standard on iPhone (flagged): Safari has no API.
const TICK_MS = 8;

export function hapticTick() {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') navigator.vibrate(TICK_MS);
  } catch {
    // Some browsers refuse vibration without a recent tap; a missed tick is harmless.
  }
}

// Where a long press may still show the browser's own menu: text the person
// types, and reading surfaces marked selectable (documents). Everywhere else a
// long press does nothing, as on a phone's home screen and app controls.
const NATIVE_MENU_SELECTOR = 'input, textarea, select, [contenteditable="true"], .selectable';

/** onContextMenu handler for the phone screen: blocks the browser menu outside text. */
export function suppressBrowserMenu(event) {
  if (typeof event.target?.closest === 'function' && event.target.closest(NATIVE_MENU_SELECTOR)) return;
  event.preventDefault();
}
