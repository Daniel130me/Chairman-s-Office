import {startColleagueCall,resolveColleagueRecipient} from './colleague-calls.mjs';
export function parseDelegatedCallRequest(value){
 const text=String(value||'').trim();
 if(!text||/^\s*(?:please\s+)?(?:call|phone|ring)\s+(?:me|myself|the chairman|chairman)\b/i.test(text))return null;
 const match=text.match(/\b(?:call|phone|ring|speak to|talk to|contact|reach)\s+(?:the\s+|our\s+)?([a-z][a-z.'-]*(?:\s+(?!and\b|about\b|regarding\b|to\b|then\b|so\b|because\b)[a-z][a-z.'-]*){0,2})/i);
 if(!match)return null;
 const recipient=match[1].trim();
 if(!recipient||/^(me|myself|you|him|her|them|chairman|himself|herself|back|someone|somebody|anyone)$/i.test(recipient))return null;
 const reportToChairman=/\b(call me back|call me and|then call me|report back|come back to me|tell me what|let me know what|update me|brief me|come and explain|call me .*tell me)\b/i.test(text);
 return {recipient,reason:text.slice(0,500),reportToChairman};
}
export async function handleDelegatedColleagueCall({user,world,contact,body,outgoingId}){
 const intent=parseDelegatedCallRequest(body);
 if(!intent)return null;
 const target=await resolveColleagueRecipient(user.id,world.id,intent.recipient,contact.id);
 if(!target.contact)return {reply:target.ambiguous?'There’s more than one person that could be. Who exactly do you mean?':'I’m not sure who “'+intent.recipient+'” is. Can you give me their full name or role?'};
 const result=await startColleagueCall({
  userId:user.id,worldId:world.id,callerId:contact.id,recipientLabel:target.contact.name,
  reason:intent.reason,reportToChairman:intent.reportToChairman,operationKey:'chairman-message:'+outgoingId
 });
 return {reply:'I’ll call '+target.contact.name+' now. '+(intent.reportToChairman?'Once we’ve spoken I’ll write up what we agreed and call you back.':'I’ll keep you posted on how it goes.')};
}
