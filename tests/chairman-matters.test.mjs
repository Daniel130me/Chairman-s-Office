import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {CHAIRMAN_MATTERS} from '../lib/chairman-matters.mjs';

test("characters' private threads are never treated as the Chairman's matters", () => {
  assert.equal(CHAIRMAN_MATTERS, 'character_goal_id IS NULL AND NOT agency_managed');
  for (const file of ['lib/desk-context.mjs', 'lib/economy.mjs', 'backend/src/scheduler.mjs', 'lib/world-engine.mjs'])
    assert.ok(readFileSync(file, 'utf8').includes("status='open' AND ${CHAIRMAN_MATTERS}"), file);
});

// Seen live: a rival's poaching drive rang as "a request from Omar Haddad".
test('a call about an outsider\'s matter names whose it is, never as a request', async () => {
  const {directionCallPreview} = await import('../lib/chairman-matters.mjs');
  const {fallbackFollowup} = await import('../lib/voicemail-rules.mjs');
  const amara = {id: 'a', name: 'Amara Okafor'};
  const omar = {id: 'o', name: 'Omar Haddad', company: 'Helix Industrial Systems'};
  const rival = directionCallPreview({caller: amara, owner: omar, title: 'Helix launches AI talent drive.'});
  assert.equal(rival, 'Amara Okafor wants your view on Omar Haddad of Helix Industrial Systems: Helix launches AI talent drive.');
  assert.doesNotMatch(rival, /request/);
  assert.equal(directionCallPreview({caller: amara, owner: amara, title: 'Q1 budget'}), 'Amara Okafor needs your direction on Q1 budget.');
  assert.equal(directionCallPreview({caller: amara, title: 'Q1 budget'}), 'Amara Okafor needs your direction on Q1 budget.');
  assert.match(fallbackFollowup({reason: rival, callerName: 'Amara Okafor'}).body, /^Hi, it’s Amara\. I was calling to get your view on Omar Haddad of Helix/);
});
