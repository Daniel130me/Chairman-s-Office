import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {canSeeChairmanDesk,GROUNDING_RULES} from '../lib/desk-context.mjs';

test('only the Chief of Staff sees the Chairman’s correspondence',()=>{
  assert.equal(canSeeChairmanDesk({kind:'internal',title:'Chief of Staff'}),true);
  assert.equal(canSeeChairmanDesk({kind:'internal',title:'Group CFO'}),false);
  assert.equal(canSeeChairmanDesk({kind:'external',title:'Chief of Staff'}),false);
  assert.equal(canSeeChairmanDesk(null),false);
});

test('grounding rules stop recaps being treated as records and stop guessing',()=>{
  assert.match(GROUNDING_RULES,/recaps .* can be wrong/);
  assert.match(GROUNDING_RULES,/never bring up a deal or figure that is not in the records/);
  assert.match(GROUNDING_RULES,/Never guess what someone said/);
  assert.match(GROUNDING_RULES,/Follow the Chairman’s topic/);
});

test('character prompts include grounding and label call recaps as memory, not records',()=>{
  const world=readFileSync(new URL('../backend/src/world.mjs',import.meta.url),'utf8');
  assert.match(world,/const grounding=await groundingContext\(/);
  assert.match(world,/your memory, not records; may contain mistakes/);
  assert.doesNotMatch(world,/' Previous calls: '/);
});
