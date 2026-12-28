import test from 'node:test';
import assert from 'node:assert/strict';
import {buildVapiCallConfig,voiceTools,DEFAULT_VAPI_MODEL} from '../lib/vapi-call-config.mjs';
import {isStale,liveVersion} from '../lib/app-version.mjs';

const contact={name:'Dr. Amara Okafor',title:'Chief of Staff',company:'Node 71 Limited'};
const data={actionToken:'p.s',voicePrompt:'PROMPT',context:'CTX',colleagues:[{name:'Omar Haddad',title:'CEO',company:'Helix'}]};

test('own engine: Vapi carries audio only, our endpoint and tools replace its model',()=>{
  const {overrides,injectSystemPrompt}=buildVapiCallConfig({data:{...data,voiceEngine:'own'},contact,origin:'https://app.example'});
  assert.equal(overrides.model.provider,'custom-llm');
  assert.equal(overrides.model.url,'https://app.example/api/voice-llm/p.s');
  assert.equal(overrides.model.tools.length,5);
  assert.equal(overrides['tools:append'],undefined);
  assert.equal(injectSystemPrompt,false);
  assert.equal(overrides.firstMessage,'Hello, Amara speaking.');
});

// The character prompt must be the system prompt from the first word: injected after
// the call started, the dashboard assistant's own prompt spoke first and every
// character opened as Amara with the dashboard's briefing (seen on 19 Dec calls).
test('Vapi engine: tools are appended and the character prompt is always the system prompt',()=>{
  const a=buildVapiCallConfig({data,contact,origin:'https://app.example'});
  assert.equal(a.overrides['tools:append'].length,5);
  assert.deepEqual(a.overrides.model,{...DEFAULT_VAPI_MODEL,messages:[{role:'system',content:'PROMPT'}]});
  assert.equal(a.injectSystemPrompt,false);
  const b=buildVapiCallConfig({data,contact,origin:'https://app.example',modelProvider:'openai',modelName:'gpt-4.1'});
  assert.deepEqual(b.overrides.model,{provider:'openai',model:'gpt-4.1',messages:[{role:'system',content:'PROMPT'}]});
  // Half a setting never pairs a provider with the wrong model.
  const c=buildVapiCallConfig({data,contact,origin:'https://app.example',modelProvider:'anthropic'});
  assert.deepEqual({provider:c.overrides.model.provider,model:c.overrides.model.model},{...DEFAULT_VAPI_MODEL});
});

test('voice tools include delegate_work so calls hand off work like texts do',()=>{
  const tool=voiceTools('https://app.example').find(t=>t.function.name==='delegate_work');
  assert.ok(tool);
  assert.deepEqual(tool.function.parameters.required,['task']);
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
