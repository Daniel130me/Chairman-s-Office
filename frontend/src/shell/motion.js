import {flushSync} from 'react-dom';

// Screen-to-screen motion for the phone shell, in the manner of One UI: an app
// grows out of the icon that opened it and shrinks back into it on Home, pages
// slide in and out within an app, and the drawer, shade and Recent apps slide or
// fade over the screen.
//
// It uses the browser's View Transitions API: the browser takes a picture of the
// screen, React swaps the state (flushSync makes that happen inside the
// transition), and CSS in style.css (section 22) animates old and new pictures
// with transform and opacity only, so the work stays on the GPU. Each kind of
// move sets data-motion on <html>, which picks the keyframes.
//
// Where the API is missing (older browsers), the page is hidden, or the person
// asked their phone for less motion, the state simply changes at once; nothing
// is ever delayed or skipped because of the animation.
//
// Non-standard note (flagged): View Transitions are a recent web platform
// feature (Chromium 111+, Safari 18+), used here only as an enhancement.

export const MOTION = Object.freeze({
  OPEN: 'open',       // an app opens from the home screen, drawer or Recent apps
  CLOSE: 'close',     // back to the home screen
  FORWARD: 'forward', // one step deeper inside an app
  BACK: 'back',       // one step back inside an app
  OVERLAY: 'overlay', // drawer, shade or Recent apps opening or closing
  UNLOCK: 'unlock',   // lock screen to the phone
  LOCK: 'lock'        // the phone to the lock screen
});

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';
// The element that holds the current screen (lock, home or app); see [data-screen] in style.css.
const SCREEN_SELECTOR = '[data-screen]';

// Each run gets a number, so a run that was cut short by a newer one doesn't
// clear the newer one's data-motion when it finishes.
let latestRun = 0;

function canAnimate() {
  return typeof document !== 'undefined'
    && typeof document.startViewTransition === 'function'
    && document.visibilityState === 'visible'
    && !window.matchMedia(REDUCED_MOTION_QUERY).matches;
}

/**
 * Where an element's centre sits inside the current screen, in pixels, so an
 * app can grow out of (and shrink back into) the icon or card that opened it.
 * Returns null when either is missing.
 */
export function originOf(element) {
  const screen = typeof document === 'undefined' ? null : document.querySelector(SCREEN_SELECTOR);
  if (!element?.getBoundingClientRect || !screen) return null;
  const box = element.getBoundingClientRect(), area = screen.getBoundingClientRect();
  if (!box.width || !box.height) return null;
  return {x: Math.round(box.left + box.width / 2 - area.left), y: Math.round(box.top + box.height / 2 - area.top)};
}

/**
 * Runs `update` (React state changes) as one animated move of the given kind.
 * `origin` ({x, y} from originOf) sets where a zoom grows from or shrinks to;
 * without it, zooms use the centre of the screen.
 */
export function runMotion(kind, update, origin = null) {
  if (!canAnimate()) {
    update();
    return;
  }
  const root = document.documentElement;
  const run = ++latestRun;
  root.dataset.motion = kind;
  if (origin) {
    root.style.setProperty('--motion-x', origin.x + 'px');
    root.style.setProperty('--motion-y', origin.y + 'px');
  } else {
    root.style.removeProperty('--motion-x');
    root.style.removeProperty('--motion-y');
  }
  const transition = document.startViewTransition(() => flushSync(update));
  transition.finished.finally(() => {
    if (run === latestRun) delete root.dataset.motion;
  });
}
