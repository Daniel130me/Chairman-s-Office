import test from 'node:test';
import assert from 'node:assert/strict';
import {mentions, leanPeople, leanCorrespondence} from '../lib/desk-context.mjs';

test('a person is mentioned by full name, a distinctive name part or their company', () => {
  assert.equal(mentions('Did Victor Sloane call?', {name: 'Victor Sloane'}), true);
  assert.equal(mentions('what did sloane want', {name: 'Victor Sloane'}), true);
  assert.equal(mentions('anything from PulseWave?', {name: 'Elena Moretti', company: 'PulseWave'}), true);
  assert.equal(mentions('ok thanks', {name: 'Victor Sloane'}), false);
  // Whole words only, and very short name parts are ignored to avoid false matches.
  assert.equal(mentions('the victory was ours', {name: 'Victor Sloane'}), false);
  assert.equal(mentions('Al said yes', {name: 'Al Chen'}), false);
  assert.equal(mentions('', {name: 'Victor Sloane'}), false);
  assert.equal(mentions('Mr. O\'Brien called', {name: "Sean O'Brien"}), true);
});

test('the lean directory keeps the whole team and only outsiders the conversation names', () => {
  const people = [
    {name: 'Daniel Mercer', kind: 'internal'},
    {name: 'Victor Sloane', kind: 'external', company: 'Sloane Capital'},
    {name: 'Ruth Mensah', kind: 'external', company: 'Regulator'}
  ];
  assert.deepEqual(leanPeople(people, 'what did Victor say?').map(p => p.name), ['Daniel Mercer', 'Victor Sloane']);
  assert.deepEqual(leanPeople(people, 'hello').map(p => p.name), ['Daniel Mercer']);
});

test('lean desk mail keeps every message with named people and one each from a few others', () => {
  const msg = (name, n) => ({name, body: name + ' ' + n});
  const messages = [msg('A One', 1), msg('A One', 2), msg('Victor Sloane', 1), msg('Victor Sloane', 2), msg('C Three', 1),
    msg('D Four', 1), msg('E Five', 1), msg('F Six', 1), msg('G Seven', 1)];
  const kept = leanCorrespondence(messages, 'what did Victor send?').map(m => m.body);
  assert.ok(kept.includes('Victor Sloane 1') && kept.includes('Victor Sloane 2'));
  // Others: the latest message each, from at most four people.
  assert.deepEqual(kept.filter(b => !b.startsWith('Victor')), ['A One 2', 'C Three 1', 'D Four 1', 'E Five 1']);
  assert.deepEqual(leanCorrespondence([], 'x'), []);
});
