import {startColleagueCall,resolveColleagueRecipient} from './colleague-calls.mjs';
/**
 * A request for this character to call someone. The verb only counts where it is asked of the
 * character: at the start of a sentence or clause, optionally after "please", "can you",
 * "I need you to" and the like. Elsewhere "call" is usually a noun or the Chairman's own plan
 * (seen live: "What time is our call on the 5th?" was read as a request to call "on the").
 */
const REQUEST_LEAD=String.raw`(?:^|[.!?;:\n]\s*|,\s+)(?:(?:please|pls|kindly)\s+)?(?:(?:can|could|would|will)\s+you\s+(?:please\s+)?|i\s+(?:need|want|would like)\s+you\s+to\s+|go\s+ahead\s+and\s+)?`;
const CALL_VERB=String.raw`(?:call|phone|ring|speak to|talk to|contact|reach)`;
const RECIPIENT=String.raw`([a-z][a-z.'-]*(?:\s+(?!(?:and|about|regarding|to|then|so|because|today|tomorrow|tonight|now|later|soon|before|after|on|at|in|for|this|next|first|asap|when|if)\b)[a-z][a-z.'-]*){0,2})`;
const DELEGATED_CALL=new RegExp(REQUEST_LEAD+CALL_VERB+String.raw`\s+(?:the\s+|our\s+)?`+RECIPIENT,'i');
/** Words that can follow the verb but are never the person to call. */
const NOT_A_PERSON=/^(?:me|myself|you|him|her|them|us|it|chairman|himself|herself|back|someone|somebody|anyone)$|^(?:on|at|in|for|with|from|by|about|when|if|again|later|soon|now|today|tonight|tomorrow|first|next|this|that|up)\b/i;
export function parseDelegatedCallRequest(value){
 const text=String(value||'').trim();
 if(!text||/^\s*(?:please\s+)?(?:call|phone|ring)\s+(?:me|myself|the chairman|chairman)\b/i.test(text))return null;
 const match=text.match(DELEGATED_CALL);
 if(!match)return null;
 const recipient=match[1].trim();
 if(!recipient||NOT_A_PERSON.test(recipient))return null;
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
