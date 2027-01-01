import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

test('unanswered texts are answered later, once, with bounded retries', () => {
  const source = read('lib/late-replies.mjs');
  assert.match(source, /m\.direction='outgoing' AND m\.channel IN \('chat','email'\)/);
  assert.match(source, /coalesce\(m\.reply_attempts,0\) < \$4/);
  assert.match(source, /SET reply_attempts=coalesce\(reply_attempts,0\)\+1/);
  assert.match(source, /withDirectAiScope\(userId, \(\) => answerLateMessage\(userId, message\), \{background: true\}\)/);
  assert.match(read('lib/world-engine.mjs'), /runStage\(w,'late-replies'/);
  assert.match(read('lib/migrate.mjs'), /ADD COLUMN IF NOT EXISTS reply_attempts smallint/);
});

test('live and late replies share one delivery path, and nothing says replies are unavailable', () => {
  const world = read('backend/src/world.mjs');
  assert.match(world, /return deliverCharacterReply\(\{user,w,c,channel,body,reply,outgoingId,mailSubject,replyCc:recipients\.cc\}\)/);
  assert.match(world, /await deliverCharacterReply\(\{user,w,c,channel,body:outgoing\.body/);
  assert.match(world, /Never mention technical problems/);
  assert.match(world, /attendees \? \$2::text/);
  for (const f of ['frontend/src/apps/messages/Conversation.jsx', 'frontend/src/apps/messages/WorldConversation.jsx']) {
    assert.doesNotMatch(read(f), /No reply is available right now/);
  }
});

test('missed-call follow-ups lapse after six hours, so a backlog never arrives weeks late', async () => {
  const source = read('lib/missed-call-messages.mjs');
  assert.match(source, /export const MISSED_CALL_FOLLOWUP_WINDOW_HOURS=6;/);
  assert.match(source, /UPDATE invites SET followup_state='skipped'/);
  assert.match(source, /UPDATE calls SET followup_state='skipped'/);
  assert.match(read('backend/src/world.mjs'), /left\(body,2000\) AS report/);
});
