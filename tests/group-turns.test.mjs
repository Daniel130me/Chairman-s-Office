import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {nextGroupTurn} from '../lib/world-conversation-rules.mjs';

// A group the Chairman writes to answers in turn: each member once, round-robin.
const a = {contact_id: 'a', name: 'Amara'}, d = {contact_id: 'd', name: 'Daniel'}, n = {contact_id: 'n', name: 'Nadia'};
const chairman = body => ({sender_contact_id: null, body});
const from = (p, body = '...') => ({sender_contact_id: p.contact_id, body});

test('after his message, the members answer one by one until all have spoken', () => {
  const group = [a, d, n];
  assert.equal(nextGroupTurn(group, [chairman('Thoughts?')]).contact_id, 'a');
  assert.equal(nextGroupTurn(group, [chairman('Thoughts?'), from(a)]).contact_id, 'd');
  assert.equal(nextGroupTurn(group, [chairman('Thoughts?'), from(a), from(d)]).contact_id, 'n');
  assert.equal(nextGroupTurn(group, [chairman('Thoughts?'), from(a), from(d), from(n)]), null);
});

test('the order carries on from whoever spoke last before his message', () => {
  const group = [a, d, n];
  const history = [chairman('One'), from(a), from(d), from(n), chairman('Two'), from(a)];
  assert.equal(nextGroupTurn(group, history).contact_id, 'd');
  // Someone who already answered his latest message is skipped.
  assert.equal(nextGroupTurn(group, [chairman('x'), from(d), from(n)]).contact_id, 'a');
});

test('nothing to answer when he has not written, or the group is empty', () => {
  assert.equal(nextGroupTurn([a, d], [from(a), from(d)]), null);
  assert.equal(nextGroupTurn([], [chairman('hi')]), null);
  assert.equal(nextGroupTurn([a], 'not a list'), null);
});

test('the engine runs the group-turn stage with a bounded window and per-pass cap', () => {
  const engine = readFileSync(new URL('../lib/world-engine.mjs', import.meta.url), 'utf8');
  const comms = readFileSync(new URL('../lib/autonomous-communications.mjs', import.meta.url), 'utf8');
  assert.match(engine, /runStage\(w,'group-turns',\(\)=>processGroupTurns\(w\.user_id\)\)/);
  assert.match(comms, /const GROUP_TURN_WINDOW_HOURS=2;/);
  assert.match(comms, /const GROUP_TURNS_PER_PASS=2;/);
  // His message is answered straight away by the first speaker; the rest follow later.
  assert.match(comms, /const speaker=nextGroupTurn\(ctx\.participants,ctx\.history\)\|\|nextConversationParticipant/);
});
