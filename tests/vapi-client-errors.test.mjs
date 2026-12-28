import test from 'node:test';
import assert from 'node:assert/strict';
import {describeVapiFailure,callScreenStatus,MID_CALL_WARNING_MESSAGE} from '../lib/vapi-client-errors.mjs';

// Nothing the player reads may name the voice provider or its machinery.
const MACHINERY = /vapi|assistant|api key|credential|account status|voice[- ]service|provider/i;

test('microphone preflight failure gives a precise permission instruction',()=>{
 const result=describeVapiFailure({type:'call-start-failed',stage:'microphone-preflight',error:'microphone-preflight-NotAllowedError'});
 assert.match(result.userMessage,/Microphone access is blocked/i);
 assert.equal(result.cause,'microphone');
 assert.equal(result.stage,'microphone-preflight');
 assert.equal(result.recoverable,false);
});
test('configuration, credential and account errors are distinguished in diagnostics but not shown to the player',()=>{
 const cases=[
  [{type:'call-start-failed',stage:'web-call-creation',error:'assistant-not-found'},'configuration'],
  [{type:'configuration-error',stage:'configuration',error:'The production public key or assistant ID is missing.'},'configuration'],
  [{type:'error',error:{message:'401 unauthorized invalid public key'}},'credentials'],
  [{type:'error',error:{message:'insufficient-credits'}},'account']
 ];
 for(const [event,cause] of cases){
  const result=describeVapiFailure(event);
  assert.equal(result.cause,cause);
  assert.match(result.summary,new RegExp('^'+cause));
  assert.match(result.userMessage,/line is unavailable/i);
  assert.doesNotMatch(result.userMessage,MACHINERY);
 }
});
test('network join failures tell the player to check the connection',()=>{
 const result=describeVapiFailure({type:'connection-timeout',stage:'daily-call-join',error:'Vapi did not confirm a live audio connection.'});
 assert.equal(result.cause,'network');
 assert.match(result.userMessage,/check your connection/i);
 assert.doesNotMatch(result.userMessage,MACHINERY);
});
test('unrecognised errors never echo raw provider detail to the player',()=>{
 const result=describeVapiFailure({type:'error',stage:'web-call-creation',error:'Vapi exploded in an unusual way'});
 assert.equal(result.cause,'unknown');
 assert.doesNotMatch(result.userMessage,MACHINERY);
 assert.match(result.summary,/Vapi exploded/);
});
test('non-fatal audio observer errors do not terminate a connected call',()=>{
 const result=describeVapiFailure({type:'audio-processing-setup-error',stage:'audio-processing-setup',error:'Local audio observer unavailable'});
 assert.equal(result.recoverable,true);
 assert.equal(result.cause,'recoverable');
 assert.doesNotMatch(result.userMessage,MACHINERY);
});
test('the call screen uses phone wording for every stage',()=>{
 assert.equal(callScreenStatus('daily-call-join'),'Connecting…');
 assert.equal(callScreenStatus('microphone-preflight'),'Waiting for microphone…');
 assert.equal(callScreenStatus('web-call-creation'),'Calling…');
 assert.equal(callScreenStatus(undefined),'Calling…');
 assert.equal(callScreenStatus('connected'),'Connected');
 assert.doesNotMatch(MID_CALL_WARNING_MESSAGE,MACHINERY);
});
test('diagnostic summaries redact credentials and URLs',()=>{
 const result=describeVapiFailure({type:'error',stage:'web-call-creation',error:'Authorization: Bearer abc123 https://secret.example/token'});
 assert.doesNotMatch(result.summary,/abc123|secret\.example/);
});
