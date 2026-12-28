// Server-side "brain" for live calls: an OpenAI-compatible, streaming
// /chat/completions endpoint that any voice platform can call (Vapi's custom-llm
// provider today). The voice platform only carries audio and speech-to-text; the
// character's prompt, context and tool definitions come from this server.
//
// Request flow per turn:
//   1. Verify the per-call token in the URL (HMAC, expires; see vapi-action-token.mjs).
//   2. Load the call's stored voice prompt (built once at call start: no extra
//      context queries on the hot path, so no added latency per turn).
//   3. Replace any incoming system prompt with ours and stream the first provider
//      that accepts the request, passing its SSE chunks straight through.
import {one} from '../backend/src/db.mjs';
import {streamingProviders,recordProviderUsage} from '../backend/src/ai.mjs';
import {withDirectAiScope} from './autonomous-ai-budget.mjs';
import {verifyVapiActionToken} from './vapi-action-token.mjs';

const MAX_TURNS=80;            // recent turns kept; the prompt already carries long-term context
const MAX_CONTENT=6000;        // per message, characters
const FIRST_BYTE_TIMEOUT_MS=8000; // give up on a slow provider and try the next one
const ALLOWED_ROLES=new Set(['user','assistant','tool']);

export class VoiceLlmError extends Error{constructor(status,message){super(message);this.status=status;}}

/** Keeps the caller's conversation turns (including tool calls/results) but never their system prompt. */
export function conversationTurns(messages){
  if(!Array.isArray(messages))throw new VoiceLlmError(400,'messages must be an array');
  return messages.filter(m=>m&&typeof m==='object'&&ALLOWED_ROLES.has(m.role)).slice(-MAX_TURNS).map(m=>{
    const turn={role:m.role};
    if(typeof m.content==='string')turn.content=m.content.slice(0,MAX_CONTENT);
    else if(m.content==null)turn.content=m.role==='assistant'?null:'';
    else turn.content=JSON.stringify(m.content).slice(0,MAX_CONTENT);
    if(m.role==='assistant'&&Array.isArray(m.tool_calls))turn.tool_calls=m.tool_calls.slice(0,8);
    if(m.role==='tool'&&typeof m.tool_call_id==='string')turn.tool_call_id=m.tool_call_id.slice(0,200);
    return turn;
  });
}

/** Keeps only the standard OpenAI function-tool fields; platform-specific extras can make providers reject the call. */
export function standardTools(tools){
  if(!Array.isArray(tools))return [];
  return tools.filter(t=>t?.type==='function'&&typeof t.function?.name==='string').slice(0,16).map(t=>({type:'function',function:{
    name:t.function.name.slice(0,64),
    ...(typeof t.function.description==='string'?{description:t.function.description.slice(0,1024)}:{}),
    ...(t.function.parameters&&typeof t.function.parameters==='object'?{parameters:t.function.parameters}:{})
  }}));
}

// Spoken replies are short; this also bounds cost and time to the first word.
const MAX_REPLY_TOKENS=400;
// Reasoning models think before answering; on a phone line that silence is the problem,
// so ask them to think as little as possible. Matched by model name.
const REASONING_MODEL=/^(?:gpt-5|o[1-9]|openai\/gpt-oss)/i;
// GPT-5.4 models accept reasoning_effort 'none', which skips thinking entirely and
// keeps the first word on the line fastest; older reasoning models' lowest setting is 'low'.
const NO_REASONING_MODEL=/^gpt-5\.4/i;

/**
 * Builds the provider-neutral part of the request: our prompt first, then the
 * conversation and the caller's tools. Sampling settings from the voice platform
 * are deliberately not forwarded: several models reject them (e.g. newer OpenAI
 * models refuse max_tokens and non-default temperature).
 */
export function providerRequest({voicePrompt,body}){
  const request={messages:[{role:'system',content:voicePrompt},...conversationTurns(body.messages)],stream:true,stream_options:{include_usage:true}};
  const tools=standardTools(body.tools);
  if(tools.length){request.tools=tools;if(['auto','none','required'].includes(body.tool_choice))request.tool_choice=body.tool_choice;}
  return request;
}

/** Adds the provider-specific length and reasoning settings. */
export function forProvider(request,provider){
  const out={...request,model:provider.model};
  if(provider.name==='openai')out.max_completion_tokens=MAX_REPLY_TOKENS;else out.max_tokens=MAX_REPLY_TOKENS;
  if(REASONING_MODEL.test(provider.model||''))out.reasoning_effort=NO_REASONING_MODEL.test(provider.model||'')?'none':'low';
  return out;
}

/** The smallest valid request, used once if a provider rejects an optional setting. */
export function minimalRequest(request){
  const {messages,stream,tools,tool_choice,model}=request;
  return {model,messages,stream,...(tools?{tools}:{}),...(tool_choice?{tool_choice}:{})};
}

// Passes SSE bytes through unchanged while reading the final usage chunk for accounting.
export function usageTap(onUsage){
  const decoder=new TextDecoder();let buffer='',usage=null;
  return new TransformStream({
    transform(chunk,controller){
      controller.enqueue(chunk);
      buffer+=decoder.decode(chunk,{stream:true});
      let nl;
      while((nl=buffer.indexOf('\n'))>=0){
        const line=buffer.slice(0,nl).trim();buffer=buffer.slice(nl+1);
        if(!line.startsWith('data:')||line.includes('[DONE]'))continue;
        try{const data=JSON.parse(line.slice(5));if(data.usage)usage=data.usage;}catch{/* partial or non-JSON line */}
      }
    },
    flush(){onUsage(usage);}
  });
}

async function post(provider,payload){
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),FIRST_BYTE_TIMEOUT_MS);
  try{
    return await fetch(provider.url,{method:'POST',signal:controller.signal,
      headers:{'Content-Type':'application/json',Authorization:'Bearer '+provider.key},body:JSON.stringify(payload)});
  }catch(error){return {ok:false,status:error?.name==='AbortError'?'timeout':'network',text:async()=>String(error?.message||error)};}
  finally{clearTimeout(timer);}
}

// Logged so a silent call can be diagnosed from the runtime logs. Provider error
// bodies describe the request, not credentials; they are still truncated.
async function logFailure(provider,res,attempt){
  const detail=await res.text?.().catch(()=>'')||'';
  console.warn('[voice-llm] provider rejected',JSON.stringify({provider:provider.name,model:provider.model,attempt,status:res.status,detail:String(detail).replace(/\s+/g,' ').slice(0,300)}));
}

/** Opens a stream with the full request, then once with the minimal request on HTTP 400. */
async function openStream(provider,request){
  const full=forProvider(request,provider);
  let res=await post(provider,full);
  if(res.ok&&res.body)return res;
  await logFailure(provider,res,'full');
  if(res.status!==400)return null;
  res=await post(provider,minimalRequest(full));
  if(res.ok&&res.body)return res;
  await logFailure(provider,res,'minimal');
  return null;
}

/**
 * @param {string} token per-call token from the URL path
 * @param {object} body  OpenAI chat.completions request from the voice platform
 * @returns {Promise<Response>} text/event-stream response
 */
export async function voiceCompletion(token,body){
  let claims;
  try{claims=verifyVapiActionToken(token);}catch{console.warn('[voice-llm] rejected call token');throw new VoiceLlmError(401,'Invalid or expired call token');}
  const call=await one("SELECT id,voice_prompt FROM calls WHERE id=$1 AND user_id=$2 AND contact_id=$3 AND status='active'",[claims.callId,claims.userId,claims.sourceContactId]);
  if(!call?.voice_prompt){console.warn('[voice-llm] call not active or prompt missing');throw new VoiceLlmError(404,'Call is not active');}
  return withDirectAiScope(claims.userId,async()=>{
    const providers=await streamingProviders(claims.userId);
    const request=providerRequest({voicePrompt:call.voice_prompt,body:body||{}});
    const startedAt=Date.now();
    for(const provider of providers){
      const res=await openStream(provider,request);
      if(!res){await recordProviderUsage(provider.name,provider.model,1,0,null,null);continue;}
      const stream=res.body.pipeThrough(usageTap(usage=>{
        recordProviderUsage(provider.name,provider.model,1,1,usage?.prompt_tokens,usage?.completion_tokens).catch(()=>{});
      }));
      console.info('[voice-llm] reply streaming',JSON.stringify({provider:provider.name,model:provider.model,ms:Date.now()-startedAt,promptChars:call.voice_prompt.length}));
      return new Response(stream,{headers:{'Content-Type':'text/event-stream; charset=utf-8','Cache-Control':'no-store','X-Accel-Buffering':'no'}});
    }
    console.warn('[voice-llm] no provider produced a reply',JSON.stringify({providers:providers.map(p=>p.name)}));
    throw new VoiceLlmError(503,'No voice provider is available');
  });
}
