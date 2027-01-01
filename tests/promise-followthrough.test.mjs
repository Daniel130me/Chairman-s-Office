import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {promisedCounterpart, promiseInstruction} from '../lib/promise-followthrough.mjs';
import {promisesLaterWork} from '../lib/promise-check.mjs';

const directory = [{id: 'a', name: 'Amara Okafor'}, {id: 's', name: 'Samuel Dube'}, {id: 'd', name: 'Daniel Mercer'}];

test('the promises seen live are recognised', () => {
  assert.ok(promisesLaterWork('I’ll get in touch with Samuel Dube right away and let you know what he’s looking for.'));
  assert.ok(promisesLaterWork('I will speak to Daniel and come back.'));
  assert.ok(!promisesLaterWork('Samuel Dube wants an update on the talent proposal.'));
});

test('a promise naming one person becomes a call to them; otherwise plain work', () => {
  assert.equal(promisedCounterpart('I’ll get in touch with Samuel Dube right away.', directory, 'a')?.id, 's');
  assert.equal(promisedCounterpart('I’ll follow up and let you know.', directory, 'a'), null);
  assert.equal(promisedCounterpart('I’ll ask Samuel Dube and Daniel Mercer.', directory, 'a'), null);   // several: no guess
  assert.equal(promisedCounterpart('Amara Okafor here, I’ll follow up.', directory, 'a'), null);      // herself
});

test('the handoff records his question and her promise, and is wired into replies', () => {
  assert.equal(promiseInstruction('What does Samuel dube want?', 'I’ll get in touch with him.'),
    'The Chairman asked: "What does Samuel dube want?". You told him: "I’ll get in touch with him.". Do what you promised and report back.');
  const src = readFileSync('backend/src/world.mjs', 'utf8');
  assert.ok(src.includes('if(reply&&!queued)await followThroughOnPromise({user,world:w,contact:c,body,reply,outgoingId})'));
});
