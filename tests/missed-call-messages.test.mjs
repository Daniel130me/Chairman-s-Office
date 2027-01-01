import test from 'node:test';
import assert from 'node:assert/strict';
import {parseFollowup,fallbackFollowup,outgoingFollowupStatuses} from '../lib/missed-call-messages.mjs';
test('no provider result remains retryable',()=>{assert.equal(parseFollowup(null),null);assert.equal(parseFollowup({leaveMessage:true,body:' '}),null);assert.equal(parseFollowup({leaveMessage:'true',body:'hello'}),null);});
test('caller can elect not to leave a message',()=>assert.deepEqual(parseFollowup({leaveMessage:false}),{leaveMessage:false}));
test('valid message is preserved and bounded',()=>{
 assert.deepEqual(parseFollowup({leaveMessage:true,body:' Please call me back. '}),{leaveMessage:true,body:'Please call me back.',mode:'text'});
 assert.equal(parseFollowup({leaveMessage:true,body:'a'.repeat(2001)}),null);
});
test('rejects a voicemail that greets the caller instead of the recipient',()=>{
 assert.equal(parseFollowup({leaveMessage:true,mode:'voicemail',body:'Hi Daniella, sorry I missed your call.'},{callerName:'Daniella'}),null);
});
test('rejects fabricated phone numbers and a different caller identity',()=>{
 assert.equal(parseFollowup({leaveMessage:true,mode:'voicemail',body:'Hi Chairman, call me back at 555-1234.'},{callerName:'Victor'}),null);
 assert.equal(parseFollowup({leaveMessage:true,mode:'voicemail',body:'Hi Chairman, this is Alex. I missed your call.'},{callerName:'Victor'}),null);
});
test('keeps a correctly addressed first-person voicemail',()=>{
 assert.deepEqual(parseFollowup({leaveMessage:true,mode:'voicemail',body:'Chairman Oluwagbenga, I was calling to review the priorities.'},{callerName:'Daniella'}),{leaveMessage:true,body:'Chairman Oluwagbenga, I was calling to review the priorities.',mode:'voicemail'});
});
test('fallback voicemail preserves caller and recipient roles',()=>{
 assert.equal(fallbackFollowup({recipientName:'Oluwagbenga',recipientTitle:'Chairman',reason:'Daniella would like to review your priorities and outstanding decisions.'}).body,'Hi, sorry I missed you. I was calling to review your priorities and outstanding decisions. Call me back when you get a chance.');
 assert.equal(fallbackFollowup({recipientName:'Oluwagbenga',recipientTitle:'Chairman',reason:'Daniel Mercer needs your direction on Strategic acquisition opportunity.'}).body,'Hi, sorry I missed you. I was calling to get your direction on Strategic acquisition opportunity. Call me back when you get a chance.');
 assert.equal(fallbackFollowup({recipientName:'Oluwagbenga',reason:'Daniella would like to review the plan.',callerName:'Dr. Daniella Obi'}).body,'Hi, it’s Daniella. I was calling to review the plan. Call me back when you get a chance.');
 assert.match(fallbackFollowup({recipientName:'Oluwagbenga',recipientTitle:'Chairman',callDirection:'outgoing'}).body,/Sorry I missed your call/);
});

test('both missed and declined outgoing calls may receive a follow-up message',()=>{assert.deepEqual(outgoingFollowupStatuses,['missed','declined']);});

// Seen live: on a day every background provider was rate-limited or unpaid, a declined caller's
// follow-up failed every attempt because background work is kept off the provider reserved for
// the Chairman's own messages. A follow-up is a message he reads, so it uses that order.
test('missed-call follow-ups use the Chairman-message provider order and never lapse silently', async () => {
  const {readFileSync} = await import('node:fs');
  const {orderForPurpose} = await import('../lib/provider-health.mjs');
  const src = readFileSync('lib/missed-call-messages.mjs', 'utf8');
  assert.equal((src.match(/\{json:true,fallback:null,purpose:FOLLOWUP_PURPOSE\}/g) || []).length, 2);
  assert.match(src, /const FOLLOWUP_PURPOSE='text';/);
  assert.match(src, /Missed-call follow-up lapsed after failed attempts/);
  const order = ['groq', 'freeai', 'gemini', 'openrouter', 'cloudflare'];
  assert.equal(orderForPurpose(order, {purpose: 'text', background: true})[0], 'cloudflare');
  assert.ok(!orderForPurpose(order, {background: true}).includes('cloudflare'));
});
