import {keepSpokenSentences,earlierThisRoundRule} from './meeting-rules.mjs';

/** The size of a group chat the Chairman starts: at least two others, at most six. */
export const GROUP_MIN=2,GROUP_MAX=6;

// Choose the next participant after the most recent character response.
// Chairman messages do not reset the round-robin order.
export function nextConversationParticipant(participants,history=[]){
 if(!Array.isArray(participants)||participants.length===0)return null;
 if(participants.length===1)return participants[0];
 const ids=new Set(participants.map(p=>p.contact_id));
 const previous=[...history].reverse().find(message=>message?.sender_contact_id&&ids.has(message.sender_contact_id));
 if(!previous)return participants[0];
 const index=participants.findIndex(p=>p.contact_id===previous.sender_contact_id);
 return participants[(index<0?0:index+1)%participants.length];
}

/**
 * Who answers next in a group after the Chairman has written, or null when everyone
 * has had their turn. Pure. history is oldest first; a message with no
 * sender_contact_id is the Chairman's.
 *
 * Each person answers his latest message once, in round-robin order from whoever
 * spoke last, so a group of three gives three replies in turn rather than one.
 */
export function nextGroupTurn(participants,history=[]){
 if(!Array.isArray(participants)||participants.length===0||!Array.isArray(history))return null;
 let lastChairman=-1;
 for(let i=history.length-1;i>=0;i--)if(history[i]&&!history[i].sender_contact_id){lastChairman=i;break;}
 if(lastChairman<0)return null;   // he has not written: nothing to answer
 const answered=new Set(history.slice(lastChairman+1).map(m=>m?.sender_contact_id).filter(Boolean));
 if(participants.every(p=>answered.has(p.contact_id)))return null;
 // Round-robin from the last speaker, skipping anyone who has already answered him.
 let candidate=nextConversationParticipant(participants,history);
 for(let step=0;step<participants.length;step++){
  if(!answered.has(candidate.contact_id))return candidate;
  const index=participants.findIndex(p=>p.contact_id===candidate.contact_id);
  candidate=participants[(index+1)%participants.length];
 }
 return null;
}


/** The most sentences one group-chat reply keeps: a text to colleagues, not a memo. */
export const GROUP_REPLY_MAX_SENTENCES=4;
// A line that opens as a list item: "1. ", "2) ", "- ", "• ".
const LIST_MARKER=/^\s*(?:\d{1,2}[.)]|[-•*])\s+/;

/**
 * A group-chat reply as a person texts it. Seen live: after Tunde answered with a numbered
 * three-point plan, Nadia copied the format, though the prompt asks for plain sentences.
 * List markers are dropped, the lines run together as one message, and it stops after
 * GROUP_REPLY_MAX_SENTENCES whole sentences.
 */
export function groupChatText(text){
 if(typeof text!=='string')return text;
 const joined=text.split('\n').map(line=>line.replace(LIST_MARKER,'').trim()).filter(Boolean)
  // A line without its own full stop still ends a thought once the lines are joined.
  .map((line,i,all)=>i<all.length-1&&!/[.!?:]$/.test(line)?line+'.':line)
  .join(' ');
 return keepSpokenSentences(joined,GROUP_REPLY_MAX_SENTENCES);
}

/**
 * Who has already answered the Chairman's latest message in a group, as the rule that
 * tells the next person not to repeat them (the same rule the boardroom uses). Seen live:
 * Nadia's turn repeated Tunde's plan almost word for word, down to his closing line.
 * Returns '' before anyone has answered.
 */
export function earlierGroupAnswersRule(history=[]){
 const list=Array.isArray(history)?history:[];
 let lastChairman=-1;
 list.forEach((message,i)=>{if(message&&!message.sender_contact_id)lastChairman=i;});
 const answered=list.slice(lastChairman+1).filter(message=>message?.sender_contact_id).map(message=>({speaker:message.sender_name}));
 return earlierThisRoundRule(answered);
}
