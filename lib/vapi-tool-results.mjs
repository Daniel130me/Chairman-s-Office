import {createHash} from 'node:crypto';
export function describeSchedule(action,{selfCallback=false}={}){
 const who=action?.contact?.name+' ('+action?.contact?.title+')';
 const seconds=Number(action?.delaySeconds)||0;
 const when=seconds<60?seconds+' seconds':seconds%60===0?(seconds/60)+' minutes':Math.floor(seconds/60)+' minutes and '+(seconds%60)+' seconds';
 if(seconds===0){
  const caller=selfCallback?'me':who;
  // Tool results are read by the voice model; phrase them as facts plus how to say them.
  return 'Done: the call from '+caller+' has been queued for immediate delivery. If the Chairman is on this call, the next call waits until it ends. Tell him briefly who will call after this call ends; do not claim it is ringing or connected. Do not mention apps, lines or systems.';
 }
 if(selfCallback)return 'Done: your callback to the Chairman is set for '+when+' from now; if he is on another call it waits until he is free. Tell him naturally, for example that you will call him back in '+when+'. Do not mention apps or systems.';
 return 'Done: '+who+' will call the Chairman in '+when+'; if he is on another call it waits until he is free. Tell him naturally, without mentioning apps or systems.';
}
export function normalizeChairmanMessage(value){
 if(typeof value!=='string')throw new Error('The message content is missing.');
 const body=value.replace(/\r\n?/g,'\n').trim();
 if(!body)throw new Error('The message content is empty.');
 if(body.length>3500)throw new Error('The message is too long. Keep it under 3,500 characters.');
 if(/\[(?:chairman(?:['’]s)?\s+name|your\s+(?:full\s+)?name|insert\s+(?:name|phone|number))\]/i.test(body))throw new Error('The message still contains an unfinished placeholder.');
 return body;
}
export function deterministicMessageKey(callId,toolCallId){
 const bytes=createHash('sha256').update(String(callId)+'|'+String(toolCallId)).digest();
 bytes[6]=(bytes[6]&0x0f)|0x50;
 bytes[8]=(bytes[8]&0x3f)|0x80;
 const hex=bytes.subarray(0,16).toString('hex');
 return hex.slice(0,8)+'-'+hex.slice(8,12)+'-'+hex.slice(12,16)+'-'+hex.slice(16,20)+'-'+hex.slice(20,32);
}
