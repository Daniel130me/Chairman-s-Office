import test from 'node:test';
import assert from 'node:assert/strict';
import {providerOrder,aiStatus} from '../backend/src/ai.mjs';

test('AI_ORDER controls the provider priority',()=>{
  const previous=process.env.AI_ORDER;
  try{
    process.env.AI_ORDER='groq,gemini,zai,openrouter,openai';
    // The setting decides the order; providers it leaves out follow, so none is hidden.
    const order=providerOrder();
    assert.deepEqual(order.slice(0,5),['groq','gemini','zai','openrouter','openai']);
    assert.ok(order.includes('cloudflare')&&order.includes('freeai'));
    assert.equal(new Set(order).size,order.length);
  }finally{
    if(previous===undefined)delete process.env.AI_ORDER;else process.env.AI_ORDER=previous;
  }
});

test('AI_ORDER ignores unknown names and removes duplicates',()=>{
  const previous=process.env.AI_ORDER;
  try{
    process.env.AI_ORDER='groq,unknown,zai,groq';
    const order=providerOrder();
    assert.deepEqual(order.slice(0,2),['groq','zai']);
    assert.ok(!order.includes('unknown'));
    assert.equal(new Set(order).size,order.length);
  }finally{
    if(previous===undefined)delete process.env.AI_ORDER;else process.env.AI_ORDER=previous;
  }
});

test('provider status follows the configured order and model names',async()=>{
  const previous={order:process.env.AI_ORDER,groq:process.env.GROQ_API_KEY,zai:process.env.ZAI_API_KEY,zaiModel:process.env.ZAI_MODEL};
  try{
    process.env.AI_ORDER='zai,groq';
    process.env.ZAI_API_KEY='test-key';
    process.env.GROQ_API_KEY='';
    process.env.ZAI_MODEL='glm-4.7-flash';
    const status=await aiStatus();
    assert.deepEqual(status.slice(0,2),[
      {name:'zai',model:'glm-4.7-flash',configured:true,keySource:'server',savedKeyLast4:null,needsAccount:false,savedAccountLast4:null},
      {name:'groq',model:'openai/gpt-oss-20b',configured:false,keySource:null,savedKeyLast4:null,needsAccount:false,savedAccountLast4:null}
    ]);
    assert.equal(status.find(p=>p.name==='cloudflare').needsAccount,true);
  }finally{
    for(const [key,value] of [['AI_ORDER',previous.order],['GROQ_API_KEY',previous.groq],['ZAI_API_KEY',previous.zai],['ZAI_MODEL',previous.zaiModel]]){
      if(value===undefined)delete process.env[key];else process.env[key]=value;
    }
  }
});

test('the freeai provider is available by default and reads its key and model from the environment',async()=>{
  const previous={order:process.env.AI_ORDER,key:process.env.FREEAI_API_KEY,model:process.env.FREEAI_MODEL};
  try{
    delete process.env.AI_ORDER;
    assert.ok(providerOrder().includes('freeai'));
    process.env.AI_ORDER='freeai';
    process.env.FREEAI_API_KEY='test-key';
    delete process.env.FREEAI_MODEL;
    assert.deepEqual((await aiStatus(null))[0],{name:'freeai',model:'auto/coding:free',configured:true,keySource:'server',savedKeyLast4:null,needsAccount:false,savedAccountLast4:null});
  }finally{
    for(const [name,value] of [['AI_ORDER',previous.order],['FREEAI_API_KEY',previous.key],['FREEAI_MODEL',previous.model]]){
      if(value===undefined)delete process.env[name];else process.env[name]=value;
    }
  }
});

test('only background work waits longer for slow providers',async()=>{
  const {withDirectAiScope,withAutonomousScope,aiInBackground}=await import('../lib/autonomous-ai-budget.mjs');
  assert.equal(aiInBackground(),false);
  assert.equal(await withDirectAiScope('u',async()=>aiInBackground()),false,'a request the Chairman is waiting on');
  assert.equal(await withDirectAiScope('u',async()=>aiInBackground(),{background:true}),true);
  assert.equal(await withAutonomousScope('u','character-agendas',async()=>aiInBackground()),true);
});
