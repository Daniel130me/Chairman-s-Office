import test from 'node:test';
import assert from 'node:assert/strict';
import {MOTION, originOf, runMotion} from '../frontend/src/shell/motion.js';
import {hapticTick, suppressBrowserMenu} from '../frontend/src/shell/native-feel.js';

test('without view transitions the state change still happens, at once', () => {
  let ran = 0;
  runMotion(MOTION.OPEN, () => { ran += 1; }, {x: 10, y: 20});
  assert.equal(ran, 1);
});

test('originOf gives nothing when there is no element or screen', () => {
  assert.equal(originOf(null), null);
  assert.equal(originOf({}), null);
});

test('motion kinds are fixed names used by the CSS', () => {
  assert.deepEqual(Object.values(MOTION).sort(), ['back', 'close', 'forward', 'lock', 'open', 'overlay', 'unlock']);
  assert.ok(Object.isFrozen(MOTION));
});

test('the browser long-press menu stays for text fields and selectable text only', () => {
  const event = target => ({target, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }});
  const onIcon = event({closest: () => null});
  suppressBrowserMenu(onIcon);
  assert.equal(onIcon.defaultPrevented, true);
  const inField = event({closest: selector => (selector.includes('input') ? {} : null)});
  suppressBrowserMenu(inField);
  assert.equal(inField.defaultPrevented, false);
  const noTarget = event(null);
  suppressBrowserMenu(noTarget);
  assert.equal(noTarget.defaultPrevented, true);
});

test('a haptic tick is harmless where vibration is missing', () => {
  assert.doesNotThrow(() => hapticTick());
});
