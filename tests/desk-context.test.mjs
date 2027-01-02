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
  assert.match(world,/groundingContext\(\{userId:user.id/);
  assert.match(world,/\[economy,assigned,externalContext,grounding,handoffs,ownDocuments,upcomingMeetings,competition,people,travel,bookedWithChairman\]=await Promise.all/);
  assert.match(world,/handoffContext\(user\.id,contact\.id\)/);
  assert.match(world,/your memory, not records; may contain mistakes/);
  assert.doesNotMatch(world,/' Previous calls: '/);
});

import {callDiagnostics} from '../lib/call-summary-rules.mjs';
import {normalizeTranscript,mergeTranscript} from '../lib/executive-experience-rules.mjs';
import {toJsonLines} from '../lib/conversation-export.mjs';

test('call diagnostics are trimmed, bounded and validated before storage',()=>{
  const d=callDiagnostics({failure:{type:'voice-error',stage:'  daily-call-join ',detail:'x'.repeat(900)},vapiCallId:'3f6c1a2b-1111-4222-8333-944455556666'});
  assert.equal(d.failure.stage,'daily-call-join');
  assert.equal(d.failure.detail.length,400);
  assert.equal(d.vapiCallId,'3f6c1a2b-1111-4222-8333-944455556666');
  assert.deepEqual(callDiagnostics({failure:{type:''},vapiCallId:'bad id; DROP'}),{failure:null,vapiCallId:null});
  assert.deepEqual(callDiagnostics(undefined),{failure:null,vapiCallId:null});
});

test('transcript turns keep valid timestamps and merging still ignores them',()=>{
  const turns=normalizeTranscript([{role:'user',text:'Hi',at:'2026-11-29T11:00:00Z'},{role:'assistant',text:'Hello',at:'not a date'}]);
  assert.deepEqual(turns,[{role:'user',text:'Hi',at:'2026-11-29T11:00:00.000Z'},{role:'assistant',text:'Hello'}]);
  assert.equal(mergeTranscript([{role:'user',text:'Hi'}],turns).length,2);
});

test('export writes one JSON object per line',()=>{
  const out=toJsonLines([{type:'voice-call',id:'a'},{type:'meeting',id:'b'}]);
  assert.deepEqual(out.trim().split('\n').map(l=>JSON.parse(l).id),['a','b']);
  assert.equal(toJsonLines([]),'');
});
