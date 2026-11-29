import {toPlainText} from './plain-text.mjs';
const deliverable=/\b(debrief|recap|summary|meeting\s+minutes|call\s+notes)\b/i;
const action=/\b(send|text|message|write|prepare|share|deliver|put|save)\b/i;
export function requestsCallDebrief(transcript){
 const userText=(Array.isArray(transcript)?transcript:[])
  .filter(item=>String(item?.role||'').toLowerCase()==='user')
  .map(item=>String(item?.text||'').trim())
  .filter(Boolean).join(' ').replace(/\s+/g,' ');
 if(!userText||!deliverable.test(userText)||!action.test(userText))return false;
 return /\b(send|text|message|write|prepare|share|deliver|put|save)\b.{0,120}\b(debrief|recap|summary|meeting\s+minutes|call\s+notes)\b/i.test(userText)
  || /\b(debrief|recap|summary|meeting\s+minutes|call\s+notes)\b.{0,140}\b(to me|for me|my message|message app|messages app|as a text|via text|in messages)\b/i.test(userText);
}
export function formatCallDebrief({contactName,summary,transcript}={}){
 let content=String(summary||'').trim();
 if(!content){
  const recorded=(Array.isArray(transcript)?transcript:[])
   .filter(item=>['user','assistant'].includes(String(item?.role||'').toLowerCase()))
   .map(item=>(String(item.role).toLowerCase()==='user'?'Chairman':'Executive')+': '+String(item.text||'').trim())
   .filter(line=>!line.endsWith(': ')).slice(0,30);
  content=recorded.length
   ?'Here’s what was said on the call:\n'+recorded.join('\n')
   :'We didn’t really get into anything on that call, so there are no decisions or actions to note.';
 }
 if(content.length>5200)content=content.slice(0,5190).trimEnd()+'…';
 // Written as the executive's own note: no title banner, signature or delivery receipt.
 // contactName is accepted for compatibility; the sender is already shown on the message.
 return ('As promised, my notes from our call.\n\n'+toPlainText(content)).slice(0,5600);
}
