import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {repeatsLastText, withRepeatCheck, REPEAT_RETRY_NOTE} from '../lib/repeat-check.mjs';

// The two texts Elena sent live, nine minutes apart, when the Chairman pushed back.
const FIRST = 'I was briefed by members of your security and operations team about the architecture and the rule‑based controls. I don’t have a record of the exact individual who gave me that overview, but I can check with the team and let you know.';
const AGAIN = 'I was briefed by members of your security and operations team about the architecture and rule‑based controls, but I don’t have a record of who exactly gave me that overview. I can reach out to the team and confirm the source for you.';

test('a text that restates the same person’s last text counts as a repeat', () => {
  assert.equal(repeatsLastText(AGAIN, FIRST), true);
  assert.equal(repeatsLastText('You’re right, nobody briefed me. I overstated what I know about your systems.', FIRST), false);
});

test('short replies and missing texts never count as repeats', () => {
  assert.equal(repeatsLastText('Tuesday at 10 works.', 'Tuesday at 10 works for me.'), false);
  assert.equal(repeatsLastText(AGAIN, null), false);
  assert.equal(repeatsLastText(null, FIRST), false);
});

test('a repeat is written once more, with the note, and the rewrite is used', async () => {
  const notes = [];
  const reply = await withRepeatCheck(async note => { notes.push(note); return notes.length === 1 ? AGAIN : 'Fair point. Nobody briefed me.'; }, FIRST);
  assert.deepEqual(notes, ['', REPEAT_RETRY_NOTE]);
  assert.equal(reply, 'Fair point. Nobody briefed me.');
});

test('a reply that does not repeat costs no extra call', async () => {
  let calls = 0;
  await withRepeatCheck(async () => { calls++; return 'Something new entirely, with plenty of different words in it today.'; }, FIRST);
  assert.equal(calls, 1);
});

test('the text route checks repeats, and outsiders get their affiliation again after the exchange', () => {
  const source = readFileSync(new URL('../backend/src/world.mjs', import.meta.url), 'utf8');
  assert.ok(source.includes('repeatCheck(lastOwn),'));
  assert.equal((source.match(/replyChecks\(\{world:w,lastOwn,/g) || []).length, 2);
  assert.match(source, /contact\.kind!=='internal'&&!meeting\?'Reminder: '\+affiliationRule\(contact,world\.name\)/);
});
