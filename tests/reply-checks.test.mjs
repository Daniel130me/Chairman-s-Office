import test from 'node:test';
import assert from 'node:assert/strict';
import {runReplyChecks} from '../lib/reply-checks.mjs';

// Two simple checks: one hard (a banned word), one soft (a promise).
const hard = {name: 'hard', hard: true, problem: text => (/banned/.test(text) ? ' [no banned]' : null)};
const soft = {name: 'soft', problem: text => (/later/.test(text) ? ' [no later]' : null)};
const scripted = replies => {
  const notes = [];
  return {notes, generate: async note => { notes.push(note); return replies[notes.length - 1]; }};
};

test('a clean reply goes out after one generation', async () => {
  const {notes, generate} = scripted(['Fine.']);
  assert.equal(await runReplyChecks(generate, [hard, soft]), 'Fine.');
  assert.deepEqual(notes, ['']);
});

test('every broken rule is named in one rewrite, never more than one', async () => {
  const {notes, generate} = scripted(['banned, later', 'Better.']);
  assert.equal(await runReplyChecks(generate, [hard, soft]), 'Better.');
  assert.deepEqual(notes, ['', ' [no banned] [no later]']);
});

test('a hard rule still broken withholds the reply; a soft one is kept', async () => {
  assert.equal(await runReplyChecks(scripted(['banned', 'still banned']).generate, [hard, soft]), null);
  assert.equal(await runReplyChecks(scripted(['later', 'later again']).generate, [hard, soft]), 'later again');
});

test('a rewrite that newly breaks a hard rule falls back to the first reply', async () => {
  assert.equal(await runReplyChecks(scripted(['later', 'banned now']).generate, [hard, soft]), 'later');
});

test('a failed rewrite keeps a soft reply and withholds a hard one', async () => {
  assert.equal(await runReplyChecks(scripted(['later', null]).generate, [hard, soft]), 'later');
  assert.equal(await runReplyChecks(scripted(['banned', null]).generate, [hard, soft]), null);
  assert.equal(await runReplyChecks(scripted([null]).generate, [hard, soft]), null);
});

test('an in-place repair avoids the rewrite, and works on object replies', async () => {
  const fix = {name: 'fix', hard: true, problem: text => (/Tuesday 2 Jan/.test(text) ? ' [weekday]' : null), repair: text => text.replace('Tuesday 2 Jan', 'Saturday 2 Jan')};
  const {notes, generate} = scripted([{body: 'See you Tuesday 2 Jan.'}]);
  const reply = await runReplyChecks(generate, [fix], {textOf: r => r.body, withText: (r, body) => ({...r, body})});
  assert.deepEqual(reply, {body: 'See you Saturday 2 Jan.'});
  assert.deepEqual(notes, ['']);
});
