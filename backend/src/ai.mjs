import {orderForPurpose,markProviderFailure,markProviderSuccess,markProviderStalled,usableProviders,orderForScope,markModelLimited,usableModels} from '../../lib/provider-health.mjs';
import {reserveProviderAttempt,finishProviderAttempt,aiUserId,aiInBackground,aiStage} from '../../lib/autonomous-ai-budget.mjs';
import {sql} from './db.mjs';
import {savedProviderKeys,savedKeySummary} from '../../lib/provider-keys.mjs';
const definitions={
  groq:{url:'https://api.groq.com/openai/v1/chat/completions',model:'openai/gpt-oss-20b'},
  gemini:{model:'gemini-2.5-flash'},
  zai:{url:'https://api.z.ai/api/paas/v4/chat/completions',model:'glm-4.7-flash'},
  mistral:{url:'https://api.mistral.ai/v1/chat/completions',model:'mistral-small-latest'},
  openrouter:{url:'https://openrouter.ai/api/v1/chat/completions',model:'openai/gpt-4o-mini'},
  openai:{url:'https://api.openai.com/v1/chat/completions',model:'gpt-4.1-mini'},
  // OpenAI-compatible gateway; its free auto-routing model needs no paid credit.
  freeai:{url:'https://www.freeai.com/api/v1/chat/completions',model:'auto/coding:free'},
  // Workers AI's OpenAI-compatible endpoint; the address carries the account ID (urlFor).
  // The larger model: the 20b one mixed up dates and people in the Chairman's texts.
  // Quality over quantity: about 65 texts a day fit the free allowance instead of about 110.
  cloudflare:{url:null,model:'@cf/openai/gpt-oss-120b'}
};
const CLOUDFLARE_ACCOUNT_ID=/^[0-9a-f]{32}$/i;
/** Gemini is called natively (no chat URL); every other provider needs an address. */
const urlForOrNative=(name,c)=>name==='gemini'||!!urlFor(name,c);
/** The chat endpoint for a provider; Cloudflare's is per account. */
export function urlFor(name,c={}){
  if(name!=='cloudflare')return definitions[name]?.url||null;
  return CLOUDFLARE_ACCOUNT_ID.test(String(c.accountId||''))?'https://api.cloudflare.com/client/v4/accounts/'+c.accountId+'/ai/v1/chat/completions':null;
}
const defaultOrder=['groq','cloudflare','mistral','openrouter','openai','freeai','gemini'];

// Explicit server-only references also work in bundlers that rewrite env access.
// Read at request time; never serialize a credential to a workflow argument.
// A key the Chairman saved in Settings (lib/provider-keys.mjs) replaces the server's key.
function config(name,saved={}){
  const own=serverConfig(name);
  return saved[name]?.key?{...own,key:saved[name].key,accountId:saved[name].accountId||own.accountId,source:'saved'}:{...own,source:own.key?'server':null};
}
function serverConfig(name){
  switch(name){
    case 'groq':return {key:process.env.GROQ_API_KEY,model:process.env.GROQ_MODEL,models:groqModels()};
    case 'gemini':return {key:process.env.GEMINI_API_KEY,model:process.env.GEMINI_MODEL};
    case 'zai':return {key:process.env.ZAI_API_KEY,model:process.env.ZAI_MODEL};
    case 'mistral':return {key:process.env.MISTRAL_API_KEY,model:process.env.MISTRAL_MODEL};
    case 'openrouter':return {key:process.env.OPENROUTER_API_KEY,model:process.env.OPENROUTER_MODEL};
    case 'openai':return {key:process.env.OPENAI_API_KEY,model:process.env.OPENAI_MODEL};
    case 'freeai':return {key:process.env.FREEAI_API_KEY,model:process.env.FREEAI_MODEL};
    case 'cloudflare':return {key:process.env.CLOUDFLARE_AI_TOKEN,accountId:process.env.CLOUDFLARE_ACCOUNT_ID,model:process.env.CLOUDFLARE_AI_MODEL};
    default:return {};
  }
}
export function providerOrder(){
  const configured=process.env.AI_ORDER;
  const names=(configured?configured.split(','):defaultOrder).map(x=>x.trim().toLowerCase()).filter(x=>Object.hasOwn(definitions,x));
  // AI_ORDER sets the preferred order; providers it leaves out follow, so one added
  // later (or given a key in Settings) is never silently unusable.
  return [...new Set([...names,...defaultOrder])];
}
export async function effectiveOrder(userId=aiUserId()){
 const allowed=providerOrder();if(!userId)return allowed;
 const [row]=await sql('SELECT provider_order FROM ai_provider_preferences WHERE user_id=$1',[userId]);
 return [...new Set([...(row?.provider_order||[]).filter(x=>allowed.includes(x)),...allowed])];
}
export async function saveProviderOrder(userId,order){
 const allowed=providerOrder();if(!Array.isArray(order)||order.length!==allowed.length||new Set(order).size!==allowed.length||order.some(x=>!allowed.includes(x)))return false;
 await sql('INSERT INTO ai_provider_preferences(user_id,provider_order) VALUES($1,$2) ON CONFLICT(user_id) DO UPDATE SET provider_order=excluded.provider_order',[userId,order]);return true;
}
export async function providerUsage(userId){return sql("SELECT day::text,provider,model,attempts::text,successes::text,input_tokens::text,output_tokens::text,metered::text FROM ai_provider_usage WHERE user_id=$1 AND day >= (now() AT TIME ZONE 'UTC')::date-6 ORDER BY day DESC,provider,model",[userId]);}
async function record(provider,model,attempts,successes,input,output){
 const userId=aiUserId();if(!userId)return;const known=Number.isSafeInteger(input)&&Number.isSafeInteger(output)&&input>=0&&output>=0;
 await sql("INSERT INTO ai_provider_usage(user_id,day,provider,model,attempts,successes,input_tokens,output_tokens,metered) VALUES($1,(now() AT TIME ZONE 'UTC')::date,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT(user_id,day,provider,model) DO UPDATE SET attempts=ai_provider_usage.attempts+excluded.attempts,successes=ai_provider_usage.successes+excluded.successes,input_tokens=ai_provider_usage.input_tokens+excluded.input_tokens,output_tokens=ai_provider_usage.output_tokens+excluded.output_tokens,metered=ai_provider_usage.metered+excluded.metered",[userId,provider,model,attempts,successes,known?input:0,known?output:0,known?1:0]).catch(e=>console.warn('Provider accounting',e.code||e.name));
}
export async function aiStatus(userId){
  const summary=userId?await savedKeySummary(userId):{};
  return (await effectiveOrder(userId)).map(name=>{
    const c=config(name);
    // Never the key itself: whether one is set, whose it is, and its last four characters.
    return {name,model:c.model||definitions[name].model,configured:!!(summary[name]||c.key?.trim()),
      keySource:summary[name]?'saved':(c.key?.trim()?'server':null),savedKeyLast4:summary[name]?.last4||null,
      needsAccount:name==='cloudflare',savedAccountLast4:summary[name]?.accountLast4||null};
  });
}
export function parseOutput(value,json){
  if(typeof value!=='string'||!value.trim())return null;
  if(!json)return value.trim();
  try{return JSON.parse(value.replace(/^\s*```(?:json)?\s*|\s*```\s*$/gi,'').trim());}
  catch{return null;}
}
async function requestGemini(system,prompt,signal,json,c,dispatch){
  const model=c.model||definitions.gemini.model;
  const payload={systemInstruction:{parts:[{text:system}]},contents:[{parts:[{text:prompt}]}]};
  if(json)payload.generationConfig={responseMimeType:'application/json'};
  const response=await dispatch(()=>fetch('https://generativelanguage.googleapis.com/v1beta/models/'+encodeURIComponent(model)+':generateContent',{
    method:'POST',headers:{'Content-Type':'application/json','x-goog-api-key':c.key},
    body:JSON.stringify(payload),signal
  }));
  if(!response.ok){console.warn('AI provider HTTP status','gemini',response.status);markProviderFailure('gemini',response.status);return null;}
  const result=await response.json();await record('gemini',model,0,1,result.usageMetadata?.promptTokenCount,result.usageMetadata?.candidatesTokenCount);const parts=result.candidates?.[0]?.content?.parts||[];
  return parts.filter(p=>!p.thought&&typeof p.text==='string').map(p=>p.text).join('')||null;
}
/** Some models write their reasoning inside <think> tags before the answer; only the answer is kept. */
export function stripThinking(text){
  return String(text||'').replace(/<think>[\s\S]*?<\/think>/gi,'').replace(/^[\s\S]*<\/think>/i,'').trim();
}
/** Output room for thinking models on the free gateway. */
const THINKING_MAX_TOKENS=Object.freeze({text:4000,json:6000});
/**
 * The reply text from an OpenAI-compatible completion. Gateways return it as a
 * string, as a list of content parts, or in the older "text" field; all are read.
 */
export function completionText(result){
  const choice=result?.choices?.[0];
  const content=choice?.message?.content;
  if(typeof content==='string'&&stripThinking(content))return stripThinking(content);
  if(Array.isArray(content)){
    const joined=content.map(part=>typeof part==='string'?part:(part?.type==='text'||part?.type==='output_text')?part.text||'':'').join('');
    if(joined.trim())return joined;
  }
  if(typeof choice?.text==='string'&&choice.text.trim())return choice.text;
  return null;
}
// Groq's free limits are per model, so a rate-limited model hands over to the next.
// GROQ_MODELS (comma-separated) overrides; GROQ_MODEL, if set, goes first.
const GROQ_FREE_MODELS=Object.freeze(['openai/gpt-oss-20b','openai/gpt-oss-120b','qwen/qwen3.8-27b']);
function groqModels(){
  const configured=String(process.env.GROQ_MODELS||'').split(',').map(m=>m.trim()).filter(Boolean);
  const base=configured.length?configured:GROQ_FREE_MODELS;
  const first=String(process.env.GROQ_MODEL||'').trim();
  return first?[first,...base.filter(m=>m!==first)]:[...base];
}
async function requestCompatible(name,system,prompt,signal,json,c,dispatch){
  // Providers with several models try them in turn on a rate limit (429).
  const models=c.models?.length?usableModels(name,c.models):[c.model||definitions[name].model];
  for(const [i,model] of models.entries()){
    const outcome=await requestCompatibleModel(name,system,prompt,signal,json,{...c,model},dispatch);
    if(outcome!=='rate-limited')return outcome;
    markModelLimited(name,model);
    if(i===models.length-1)markProviderFailure(name,429,'rate_limit_exceeded');
  }
  return null;
}
async function requestCompatibleModel(name,system,prompt,signal,json,c,dispatch){
  const provider={url:urlFor(name,c)};
  const payload={model:c.model||provider.model,
    messages:[{role:'system',content:system},{role:'user',content:prompt}],temperature:json?0.3:0.78,max_tokens:json?1800:850};
  if(name==='openai'&&/^gpt-5/.test(payload.model)){
    delete payload.temperature;
    delete payload.max_tokens;
    payload.max_completion_tokens=json?3500:1800;
    payload.reasoning_effort='low';
  }
  if(name==='zai')payload.thinking={type:'disabled'};
  // Thinking models spend tokens reasoning before they answer. With a tight cap they
  // stop at finish_reason "length" with no reply, so they get room to finish:
  // the free gateway generously (it costs nothing), Groq's gpt-oss with brief reasoning.
  if(name==='freeai')payload.max_tokens=json?THINKING_MAX_TOKENS.json:THINKING_MAX_TOKENS.text;
  if(name==='groq'||name==='cloudflare'){payload.max_tokens=json?2500:1500;if(/gpt-oss/.test(payload.model))payload.reasoning_effort='low';}
  // Native JSON mode when supported; gateways/models may reject it, in which
  // case retry once without that optional field under the same time budget.
  if(json&&['groq','mistral','openrouter','openai'].includes(name))payload.response_format={type:'json_object'};
  const send=()=>dispatch(()=>fetch(provider.url,{method:'POST',headers:{'Authorization':'Bearer '+c.key,'Content-Type':'application/json'},body:JSON.stringify(payload),signal}));
  let response=await send();
  // Optional fields a provider or model may not support: drop them and try once more.
  if([400,422].includes(response.status)&&(payload.response_format||payload.reasoning_effort)){
    delete payload.response_format;
    delete payload.reasoning_effort;
    response=await send();
  }
  if(!response.ok){
    // The provider's own error code tells a spent quota (insufficient_quota) from a
    // passing rate limit (rate_limit_exceeded). Only the code is logged, never the body.
    const code=await response.json().then(body=>body?.error?.code||body?.error?.type||'',()=>'');
    console.warn('AI provider HTTP status',name,response.status,String(code).slice(0,60));
    // A per-model rate limit on a multi-model provider: the caller tries the next model.
    if(response.status===429&&c.models?.length>1&&!/quota|credit|billing|exhausted/i.test(String(code)))return 'rate-limited';
    markProviderFailure(name,response.status,code);
    return null;
  }
  const result=await response.json();await record(name,payload.model,0,1,result.usage?.prompt_tokens,result.usage?.completion_tokens);
  const text=completionText(result);
  // Log why a reply was empty (never its content), e.g. finish_reason "length" when reasoning used every token.
  if(!text)console.warn('AI provider empty completion',name,String(result.choices?.[0]?.finish_reason||'none').slice(0,30));
  return text;
}
// How long one provider may take. 14s keeps a reply to the Chairman prompt.
// The free gateway's auto-routed models are slower; it gets longer only for
// background world work, where nobody is waiting on a reply.
const PROVIDER_TIMEOUT_MS=14000;
const SLOW_PROVIDER_BACKGROUND_TIMEOUT_MS=40000;
const SLOW_PROVIDERS=new Set(['freeai']);
// patient: a reply the Chairman can wait a little for (a text, not a call). The slow
// free gateway goes first with its longer time, as a person takes a moment to text back.
function providerTimeoutMs(name,patient=false){
  return SLOW_PROVIDERS.has(name)&&(patient||aiInBackground())?SLOW_PROVIDER_BACKGROUND_TIMEOUT_MS:PROVIDER_TIMEOUT_MS;
}
export function patientOrder(order){
  return [...order.filter(n=>SLOW_PROVIDERS.has(n)),...order.filter(n=>!SLOW_PROVIDERS.has(n))];
}
// When background work last stood down because every provider was resting.
let lastCapacityWaitAt=0;
/** True if background work stood down for lack of AI capacity within the last minute. */
export function backgroundWaitingForCapacity(now=Date.now()){return now-lastCapacityWaitAt<60_000;}
/**
 * purpose: 'text' (the Chairman's texts and emails), 'conversation' (meetings and calls),
 * or none (anything else). It decides which provider is tried first (orderForPurpose).
 */
export async function ask(system,prompt,{fallback='',json=false,validate,patient=false,purpose=null}={}){
  const saved=await savedProviderKeys(aiUserId());
  const background=aiInBackground();
  // Only providers with a key count: an unconfigured provider never fails, so it would
  // otherwise look "ready" while every real provider rests, and nothing would be tried.
  const configured=(await effectiveOrder()).filter(name=>{const c=config(name,saved);return c.key?.trim()&&urlForOrNative(name,c);});
  const usable=usableProviders(configured,Date.now(),{lastResort:!background});
  const order=purpose?orderForPurpose(usable,{purpose,background}):patient?patientOrder(usable):orderForPurpose(usable,{background});
  // Every provider is resting: background work waits instead of retrying them all.
  if(background&&!order.length){lastCapacityWaitAt=Date.now();console.info('[AI] background waits: every provider is resting',aiStage()||'direct');return fallback;}
  // Size only, never content: lets background prompt trimming be measured on real traffic.
  if(background)console.info('[Prompt] background',aiStage()||'direct',system.length+prompt.length,'chars');
  let attempted=0;
  for(const name of order){
    const c=config(name,saved);
    if(!c.key?.trim()){console.warn('AI provider not configured',name);continue;}
    attempted++;
    const controller=new AbortController();
    const timeout=setTimeout(()=>controller.abort(),providerTimeoutMs(name,patient));
    let ticket=null,outputCharacters=0,success=false;
    const dispatch=async fn=>{if(ticket)await finishProviderAttempt(ticket,0,false);ticket=null;ticket=await reserveProviderAttempt(name,system.length+prompt.length);await record(name,c.model||definitions[name].model,1,0);return fn();};
    try{
      const value=name==='gemini'
        ?await requestGemini(system,prompt,controller.signal,json,c,dispatch)
        :await requestCompatible(name,system,prompt,controller.signal,json,c,dispatch);
      outputCharacters=typeof value==='string'?value.length:0;
      const parsed=parseOutput(value,json);
      if(parsed!==null){
        // Semantically unusable JSON must not block the next provider.
        const result=validate?validate(parsed):parsed;
        if(result!==null&&result!==undefined&&result!==false){success=true;markProviderSuccess(name);return result;}
      }
      console.warn('AI provider unusable output',name,json?'json':'text');
    }catch(error){
      if(error.code==='AUTONOMY_LIMIT')throw error;
      console.warn('AI provider fallback',name,error.name||'Error');
      markProviderStalled(name);
    }finally{clearTimeout(timeout);await finishProviderAttempt(ticket,outputCharacters,success).catch(error=>console.warn('AI usage result accounting',error.code||error.name));}
  }
  console.warn('AI providers exhausted',order.join(','),'attempted',attempted);
  // Every configured provider now resting (limits hit, payment, timeouts) is a capacity
  // outage, not a bad answer: callers treat it as waiting (backgroundWaitingForCapacity).
  if(attempted&&!usableProviders(configured,Date.now()).length)lastCapacityWaitAt=Date.now();
  return fallback;
}

// OpenAI-compatible providers that can stream (used by the live voice brain), in the
// user's effective order. Keys stay server-side; callers must never serialise them.
export async function streamingProviders(userId){
  const saved=await savedProviderKeys(userId);
  // Calls are live conversation: fastest first (Groq), Cloudflare when Groq is spent.
  return orderForPurpose(await effectiveOrder(userId),{purpose:'conversation'}).map(name=>{
    const c=config(name,saved);
    return {name,url:urlFor(name,c),model:c.model||definitions[name].model,key:c.key?.trim()};
  }).filter(p=>p.url&&p.key);
}
// Usage accounting for streamed completions; attributed to the current AI scope's user.
export const recordProviderUsage=(provider,model,attempts,successes,input,output)=>record(provider,model,attempts,successes,input,output);
