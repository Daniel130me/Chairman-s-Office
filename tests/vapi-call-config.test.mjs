import test from 'node:test';
import assert from 'node:assert/strict';
import {buildVapiCallConfig,voiceTools} from '../lib/vapi-call-config.mjs';
import {isStale,liveVersion} from '../lib/app-version.mjs';

const contact={name:'Dr. Amara Okafor',title:'Chief of Staff',company:'Node 71 Limited'};
const data={actionToken:'p.s',voicePrompt:'PROMPT',context:'CTX',colleagues:[{name:'Omar Haddad',title:'CEO',company:'Helix'}]};

test('own engine: Vapi carries audio only, our endpoint and tools replace its model',()=>{
  const {overrides,injectSystemPrompt}=buildVapiCallConfig({data:{...data,voiceEngine:'own'},contact,origin:'https://app.example'});
  assert.equal(overrides.model.provider,'custom-llm');
  assert.equal(overrides.model.url,'https://app.example/api/voice-llm/p.s');
  assert.equal(overrides.model.tools.length,4);
  assert.equal(overrides['tools:append'],undefined);
  assert.equal(injectSystemPrompt,false);
  assert.equal(overrides.firstMessage,'Hello, Amara speaking.');
});

test('Vapi engine: tools are appended and the prompt is injected unless provider/model are set',()=>{
  const a=buildVapiCallConfig({data,contact,origin:'https://app.example'});
  assert.equal(a.overrides['tools:append'].length,4);
  assert.equal(a.overrides.model,undefined);
  assert.equal(a.injectSystemPrompt,true);
  const b=buildVapiCallConfig({data,contact,origin:'https://app.example',modelProvider:'openai',modelName:'gpt-4o'});
  assert.deepEqual(b.overrides.model.messages,[{role:'system',content:'PROMPT'}]);
  assert.equal(b.injectSystemPrompt,false);
});

test('without a call token no tools or custom brain are configured',()=>{
  const {overrides}=buildVapiCallConfig({data:{voiceEngine:'own'},contact,origin:'https://app.example'});
  assert.equal(overrides.model,undefined);
  assert.equal(overrides['tools:append'],undefined);
});

test('tool definitions carry no properties Vapi has rejected before (strict, blocking)',()=>{
  const json=JSON.stringify(voiceTools('https://app.example'));
  assert.doesNotMatch(json,/"strict"|"blocking"/);
  assert.match(json,/https:\/\/app\.example\/api\/vapi\/tools/);
});

test('version check only reports stale for two known, different versions',async()=>{
  assert.equal(isStale('a1','b2'),true);
  assert.equal(isStale('a1','a1'),false);
  assert.equal(isStale('development','b2'),false);
  assert.equal(isStale('a1',null),false);
  assert.equal(await liveVersion(async()=>({ok:true,json:async()=>({version:'b2'})})),'b2');
  assert.equal(await liveVersion(async()=>{throw new Error('offline');}),null);
  assert.equal(await liveVersion(async()=>({ok:false})),null);
});
