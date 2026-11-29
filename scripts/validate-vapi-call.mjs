// Sends the exact web-call request the PWA sends to Vapi and reports whether Vapi
// accepts it. This is how a call can be tested without a phone.
//
// Usage: VAPI_PUBLIC_KEY=... VAPI_ASSISTANT_ID=... APP_ORIGIN=https://... \
//        node scripts/validate-vapi-call.mjs [own|vapi]
//
// The public key is the same one shipped in the app (it is not a secret). A created
// room that nobody joins is closed by Vapi; the room URL is never printed.
import {buildVapiCallConfig} from '../lib/vapi-call-config.mjs';

const mode=process.argv[2]==='vapi'?'vapi':'own';
const {VAPI_PUBLIC_KEY:key,VAPI_ASSISTANT_ID:assistantId,APP_ORIGIN:origin}=process.env;
if(!key||!assistantId||!origin){console.error('VAPI_PUBLIC_KEY, VAPI_ASSISTANT_ID and APP_ORIGIN are required.');process.exit(2);}

// Representative call data: a syntactically valid (but unsigned) token keeps the
// request shape identical to production while giving it no authority anywhere.
const data={
  actionToken:'validation-only.invalid-signature',voiceEngine:mode,voicePrompt:'Validation prompt.',context:'Validation context.',
  colleagues:[{name:'Omar Haddad',title:'Founder and CEO',company:'Helix Industrial Systems'}]
};
const {overrides}=buildVapiCallConfig({data,contact:{name:'Amara Okafor',title:'Chief of Staff',company:'Node 71 Limited'},chairmanName:'Chairman',origin});

const res=await fetch('https://api.vapi.ai/call/web',{method:'POST',
  headers:{'Content-Type':'application/json',Authorization:'Bearer '+key},
  body:JSON.stringify({assistantId,assistantOverrides:overrides})});
const body=await res.json().catch(()=>({}));
if(res.ok){
  console.log('ACCEPTED ('+mode+'): HTTP '+res.status+', call id '+(body.id||'unknown')+', model provider '+(body.assistantOverrides?.model?.provider||body.assistant?.model?.provider||'saved'));
}else{
  console.log('REJECTED ('+mode+'): HTTP '+res.status+' '+JSON.stringify(body.message||body.error||body).slice(0,600));
  process.exitCode=1;
}
