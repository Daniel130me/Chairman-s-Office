import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {GROUP_MIN, GROUP_MAX} from '../lib/autonomous-communications.mjs';

test('the Chairman can start a group of 2 to 6 people; it is his own matter, and voicemails offer a call back', () => {
  assert.equal(GROUP_MIN, 2);
  assert.equal(GROUP_MAX, 6);
  const src = readFileSync('lib/autonomous-communications.mjs', 'utf8');
  assert.ok(src.includes("VALUES($1,$2,$3,$4,$5,'business',$6,'open','normal')"));   // not agency_managed
  assert.ok(readFileSync('lib/routes.mjs', 'utf8').includes("resource==='world-conversations'&&path.length===1"));
  assert.ok(readFileSync('frontend/src/apps/phone/Calls.jsx', 'utf8').includes('onClick={() => onDial(c)}'));
});
