import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const read = f => readFileSync(f, 'utf8');

test('voicemails carry two headlines at most and only the memories about the call', () => {
  const src = read('lib/missed-call-messages.mjs');
  assert.equal((src.match(/realWorldDecisionContext\(job\.user_id,VOICEMAIL_NEWS_LIMIT\)/g) || []).length, 2);
  assert.match(src, /VOICEMAIL_NEWS_LIMIT=2/);
  assert.match(src, /relevantMemories\(compactCharacterContext\(intelligence,externalContext\)\.memories,\[job\.subject,job\.preview\]/);
  assert.match(src, /relevantMemories\(compactCharacterContext\(intelligence,externalContext\)\.memories,\[job\.summary,job\.transcript\]/);
});

test('decisions carry the memories that bear on the matter', () => {
  assert.match(read('lib/character-agency.mjs'), /ownMemories:relevantMemories\(compact\.memories,JSON\.stringify\(row\.evidence\|\|\{\}\),DECISION_MEMORY_LIMIT\)/);
});

test('background prompt sizes are logged as numbers only', () => {
  const ai = read('backend/src/ai.mjs');
  const line = ai.slice(ai.indexOf("console.info('[Prompt] background'"), ai.indexOf('\n', ai.indexOf("console.info('[Prompt] background'")));
  assert.match(line, /system\.length\+prompt\.length/);
  assert.doesNotMatch(line, /,system,|,prompt[,)]/);
});
