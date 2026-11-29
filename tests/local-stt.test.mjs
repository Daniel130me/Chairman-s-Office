import test from 'node:test';
import assert from 'node:assert/strict';
import {localSttPreference,setLocalSttPreference,LOCAL_STT_KEY,createLocalStt} from '../frontend/src/local-stt.mjs';
test('local recognition is opt-in and device-scoped',()=>{
 const values=new Map(),storage={getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v)};
 assert.equal(localSttPreference(storage),'vapi');
 setLocalSttPreference(storage,'sherpa');assert.equal(values.get(LOCAL_STT_KEY),'sherpa');assert.equal(localSttPreference(storage),'sherpa');
 setLocalSttPreference(storage,'anything else');assert.equal(localSttPreference(storage),'vapi');
 assert.equal(localSttPreference({getItem(){throw Error('blocked');}}),'vapi');
});
test('worker is terminated and late results ignored when stopped',async()=>{
 const previous=globalThis.Worker;
 let mock,closed=false;
 class FakeWorker {constructor(){mock=this;}terminate(){closed=true;}postMessage(){}}
 globalThis.Worker=FakeWorker;
 try{
  const results=[],engine=createLocalStt({onFinal:t=>results.push(t)});
  const prep=engine.prepare();mock.onmessage({data:{type:'ready'}});await prep;
  engine.setPaused(false);mock.onmessage({data:{type:'final',generation:0,text:'hello'}});
  engine.setPaused(true);engine.setPaused(false);
  mock.onmessage({data:{type:'final',generation:0,text:'stale'}});
  mock.onmessage({data:{type:'final',generation:1,text:'new'}});
  engine.stop();mock.onmessage({data:{type:'final',generation:1,text:'late'}});
  assert.equal(closed,true);assert.deepEqual(results,['hello','new']);
 }finally{if(previous===undefined)delete globalThis.Worker;else globalThis.Worker=previous;}
});
test('failed model startup rejects instead of silently enabling cloud transcription',async()=>{
 const previous=globalThis.Worker;
 let mock,closed=false;
 globalThis.Worker=class {constructor(){mock=this;}terminate(){closed=true;}};
 try{
  const errors=[],engine=createLocalStt({onError:t=>errors.push(t)});
  const prep=engine.prepare();mock.onmessage({data:{type:'error',message:'model unavailable'}});
  await assert.rejects(prep,/model unavailable/);assert.equal(closed,true);assert.deepEqual(errors,['model unavailable']);
 }finally{if(previous===undefined)delete globalThis.Worker;else globalThis.Worker=previous;}
});
