import {sql,transaction,uid} from '../backend/src/db.mjs';
import {ask} from '../backend/src/ai.mjs';
import {enqueueCharacterMemory} from './character-intelligence.mjs';
import {localTime,isQuiet} from './schedule.mjs';
import {addressesSelf,greetedSomeoneElse,humanizeCharacterText,HUMAN_VOICE_RULES} from './human-voice.mjs';
import {chairmanContact,messageTitle,greetsSomeoneElse,claimsPastCall,speaksOfSelf,STAKEHOLDER_CONTEXT_RULES,OWN_CONVERSATION_LIMIT,OWN_MEMORY_LIMIT} from './stakeholder-context.mjs';
import {worldPresentMoment,PRESENT_MOMENT_RULE} from './present-moment.mjs';
import {withDateCheck} from './date-check.mjs';
const clean=(v,n=600)=>typeof v==='string'?v.trim().slice(0,n):'';
// speakerName lets us reject messages written from the wrong side, e.g. Priya writing "Hi Priya".
export function parseStakeholderDecision(raw,{speakerName='',speakerKind='',speakerTitle='',chairmanName='',callsWithChairman=null}={}){
 if(!raw||!['contact','defer'].includes(raw.decision))return null;
 const reason=clean(raw.reason);if(!reason)return null;
 if(raw.decision==='defer')return {decision:'defer',reason};
 const title=clean(raw.title,140),message=clean(raw.message,1400);
 if(!title||!message||!['message','call'].includes(raw.channel))return null;
 if(speakerName&&addressesSelf(message,speakerName))return null;
 // Wrong name for him, or a call that never happened (lib/stakeholder-context.mjs).
 // Older queued jobs lack these facts, so each check runs only when the fact is known.
 if(greetsSomeoneElse(message,chairmanName))return null;
 if(speaksOfSelf(message,{name:speakerName,kind:speakerKind,title:speakerTitle}))return null;
 if(Array.isArray(callsWithChairman)&&callsWithChairman.length===0&&claimsPastCall(message))return null;
 return {decision:'contact',title,message:humanizeCharacterText(message,{speakerName,channel:'chat'}),reason,channel:raw.channel};
}
async function reserve(userId){
 await transaction(async q=>{
  const [w]=await q('SELECT id,name,region,sectors FROM worlds WHERE user_id=$1 FOR UPDATE',[userId]);if(!w)return;
  const [recent]=await q("SELECT id FROM stakeholder_engagements WHERE user_id=$1 AND created_at>=now()-interval '2 hours' LIMIT 1",[userId]);if(recent)return;
  const [pending]=await q("SELECT count(*)::int n FROM stakeholder_engagements WHERE user_id=$1 AND status='pending'",[userId]);if(pending.n>=4)return;
  const [person]=await q(`SELECT c.id,c.name,c.title,c.company,c.kind,c.agenda,c.temperament,c.trust,c.respect,c.tension
   FROM contacts c WHERE c.user_id=$1 AND c.world_id=$2 AND c.kind IN ('investor','banker','regulator','journalist','friend','adviser','partner','supplier','vendor','client','competitor','rival','former-employee')
   AND NOT EXISTS(SELECT 1 FROM stakeholder_engagements e WHERE e.user_id=c.user_id AND e.contact_id=c.id AND e.created_at>=now()-interval '24 hours')
   ORDER BY (SELECT max(e.created_at) FROM stakeholder_engagements e WHERE e.user_id=c.user_id AND e.contact_id=c.id) NULLS FIRST,c.id LIMIT 1`,[userId,w.id]);if(!person)return;
  // Outsiders see only public setup facts and their own interactions, not private
  // balances, other contacts' messages, HR cases or unrelated internal documents.
  const history=await q('SELECT direction,channel,body,created_at FROM messages WHERE user_id=$1 AND contact_id=$2 ORDER BY created_at DESC LIMIT 8',[userId,person.id]);
  const matters=await q('SELECT title,category,summary,status FROM threads WHERE user_id=$1 AND contact_id=$2 ORDER BY updated_at DESC LIMIT 4',[userId,person.id]);
  const contracts=await q("SELECT title,contract_type,value,status,terms FROM business_contracts WHERE user_id=$1 AND counterparty=$2 ORDER BY updated_at DESC LIMIT 4",[userId,person.company]);
  const moves=await q('SELECT title,description,impact,created_at FROM market_moves WHERE user_id=$1 AND contact_id=$2 ORDER BY created_at DESC LIMIT 3',[userId,person.id]);
  // Their own conversations with the Chairman's people, and their own memories: they
  // took part in these, so seeing them reveals nothing private (lib/stakeholder-context.mjs).
  const ownConversations=await q(`SELECT x.sender_name AS from_name,r.name AS to_name,x.body,x.created_at FROM world_conversation_messages x
    LEFT JOIN contacts r ON r.id=x.recipient_contact_id AND r.user_id=x.user_id
    WHERE x.user_id=$1 AND (x.sender_contact_id=$2 OR x.recipient_contact_id=$2) ORDER BY x.created_at DESC LIMIT $3`,[userId,person.id,OWN_CONVERSATION_LIMIT]);
  const ownMemories=await q(`SELECT content,occurred_at FROM character_memories WHERE user_id=$1 AND contact_id=$2 AND sensitivity<>'restricted'
    ORDER BY importance DESC,occurred_at DESC LIMIT $3`,[userId,person.id,OWN_MEMORY_LIMIT]);
  // His name, and every call or meeting they have really had with him.
  const [chairman]=await q('SELECT name FROM users WHERE id=$1',[userId]);
  const calls=await q(`SELECT subject,status,created_at FROM invites WHERE user_id=$1 AND contact_id=$2 AND status IN ('accepted','answered','completed','missed','declined')
    ORDER BY created_at DESC LIMIT 6`,[userId,person.id]);
  // Own matters may contain internal notes. Supply titles and category only.
  const context={world:{name:w.name,region:w.region,sectors:w.sectors},person,chairman_name:chairman?.name||null,calls_with_chairman:calls.reverse(),
   history:history.reverse(),...chairmanContact(history),
   own_conversations:ownConversations.reverse(),own_memories:ownMemories,
   matters:matters.map(({title,category,status})=>({title,category,status})),contracts:contracts.map(({title,contract_type,value,status})=>({title,contract_type,value,status})),moves};
  await q('INSERT INTO stakeholder_engagements(id,user_id,world_id,contact_id,context,operation_key) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(user_id,operation_key) DO NOTHING',[uid(),userId,w.id,person.id,JSON.stringify(context),'stakeholder:'+person.id+':'+new Date().toISOString().slice(0,10)]);
 });
}
export async function processStakeholders(userId){
 await reserve(userId);
 const [job]=await sql(`WITH due AS (SELECT id FROM stakeholder_engagements WHERE user_id=$1 AND status='pending' AND (attempted_at IS NULL OR attempted_at<now()-interval '30 minutes') ORDER BY created_at LIMIT 1 FOR UPDATE SKIP LOCKED)
 UPDATE stakeholder_engagements e SET attempts=attempts+1,attempted_at=now() FROM due WHERE e.id=due.id RETURNING e.*`,[userId]);if(!job)return;
 // The present moment is set when the message is written, not when the job was queued.
 const now=await worldPresentMoment(userId);
 // Wrong dates are rewritten once or the message is withheld (lib/date-check.mjs).
 const decision=await withDateCheck(note=>ask('Act independently as the named stakeholder, not as the Chairman or an employee. Pursue your own interests, with the supplied relationship history and facts. An unsolicited nonbinding invitation, question, offer, concern or request is allowed; do not fabricate real-world facts, financial commitments, private knowledge, signed agreements or completed actions. Do not invent a crisis to force a response. Choose defer if nothing meaningful. Return JSON {decision:"contact"|"defer",reason,title,message,channel:"message"|"call"}. If calling, the message is a short reason for the call, not a claim that the Chairman answered. The message is written BY you (context.person) TO the Chairman of the group: first person, from your side of the relationship; never address yourself or write as if you were the Chairman or his company. '+HUMAN_VOICE_RULES+' '+STAKEHOLDER_CONTEXT_RULES+' Now: '+now+'. '+PRESENT_MOMENT_RULE+note,JSON.stringify(job.context),{json:true,fallback:null,validate:raw=>parseStakeholderDecision(raw,{speakerName:job.context?.person?.name,speakerKind:job.context?.person?.kind,speakerTitle:job.context?.person?.title,chairmanName:job.context?.chairman_name,callsWithChairman:job.context?.calls_with_chairman})}),
  {now,textOf:d=>d?.decision==='contact'?String(d.message||''):'',withText:(d,text)=>({...d,message:text})});
 if(!decision){
  if(job.attempts>=5)await sql("UPDATE stakeholder_engagements SET status='failed',completed_at=now() WHERE id=$1 AND user_id=$2 AND status='pending' AND attempts=$3",[job.id,userId,job.attempts]);
  const e=Error('Stakeholder AI unavailable');e.code='AI_STAKEHOLDER_UNAVAILABLE';throw e;
 }
 await transaction(async q=>{
  const [w]=await q('SELECT id,timezone FROM worlds WHERE id=$1 AND user_id=$2 FOR UPDATE',[job.world_id,userId]);if(!w)return;
  const [h]=await q("SELECT * FROM stakeholder_engagements WHERE id=$1 AND user_id=$2 AND status='pending' AND attempts=$3 FOR UPDATE",[job.id,userId,job.attempts]);if(!h)return;
  const [p]=await q('SELECT id,name,kind FROM contacts WHERE id=$1 AND user_id=$2 AND world_id=$3',[h.contact_id,userId,w.id]);if(!p)return;
  if(decision.decision==='defer'){await q("UPDATE stakeholder_engagements SET status='deferred',decision=$1,completed_at=now() WHERE id=$2",[JSON.stringify(decision),h.id]);return;}
  // A message that opens by greeting someone else ("Hi Adewale") was not written to the
  // Chairman: it is set aside rather than shown to him under the wrong name.
  const [chairman]=await q('SELECT name FROM users WHERE id=$1',[userId]);
  const others=await q('SELECT name FROM contacts WHERE user_id=$1 AND world_id=$2 AND id<>$3',[userId,w.id,p.id]);
  if(greetedSomeoneElse(decision.message,{readerName:chairman?.name||'',people:others})){
   await q("UPDATE stakeholder_engagements SET status='deferred',decision=$1,completed_at=now() WHERE id=$2",[JSON.stringify({...decision,reason:'misaddressed'}),h.id]);return;
  }
  const tid=uid();
  // A fresh message never reads as a reply to something he did not write.
  const title=messageTitle(decision.title,!!h.context?.chairman_has_written)||'Message from '+p.name;
  await q("INSERT INTO threads(id,user_id,world_id,contact_id,title,category,summary,priority) VALUES($1,$2,$3,$4,$5,'network',$6,'normal')",[tid,userId,w.id,p.id,title,decision.message]);
  const [settings]=await q('SELECT * FROM settings WHERE user_id=$1',[userId]);
  const now=localTime(w.timezone),quiet=settings?.quiet_enabled&&isQuiet(now.minute,settings.quiet_start,settings.quiet_end);
  const [count]=await q("SELECT count(*)::int n FROM invites WHERE user_id=$1 AND created_at>=now()-interval '24 hours'",[userId]);
  const call=decision.channel==='call'&&!quiet&&settings&&count.n<settings.max_daily;
  // Calls and messages are explicit alternative deliveries. Missed calls use the
  // existing persisted callback/voicemail path; never mark a call as answered.
  let messageId=null;
  if(call)await q('INSERT INTO invites(id,user_id,world_id,contact_id,thread_id,kind,subject,preview,due_at,schedule_key) VALUES($1,$2,$3,$4,$5,$6,$7,$8,now(),$9)',[uid(),userId,w.id,p.id,tid,'network','Incoming call · '+p.name,decision.message.slice(0,500),h.operation_key+':call']);
  else{
   messageId=uid();
   await q("INSERT INTO messages(id,user_id,world_id,contact_id,direction,channel,body) VALUES($1,$2,$3,$4,'incoming','chat',$5)",[messageId,userId,w.id,p.id,decision.message]);
  }
  await enqueueCharacterMemory(q,{userId,worldId:w.id,contactId:p.id,sourceType:'stakeholder-outreach',sourceId:h.id,context:{title,message:decision.message,reason:decision.reason,deliveredVia:call?'call-invitation':'message',threadId:tid}});
  await q("UPDATE stakeholder_engagements SET status='sent',thread_id=$1,decision=$2,completed_at=now() WHERE id=$3",[tid,JSON.stringify({...decision,deliveredVia:call?'call-invitation':'message',messageId}),h.id]);
  await q('INSERT INTO events(id,user_id,world_id,thread_id,contact_id,kind,title,body) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',[uid(),userId,w.id,tid,p.id,'stakeholder-contact',title,p.name+': '+decision.message]);
  await q('UPDATE contacts SET last_contact_at=now() WHERE id=$1 AND user_id=$2',[p.id,userId]);
 });
}
export async function stakeholderSnapshot(userId){
 return sql("SELECT e.id,e.contact_id,e.thread_id,e.status,e.decision,e.created_at,e.completed_at,c.name AS contact_name,c.company,c.kind FROM stakeholder_engagements e JOIN contacts c ON c.id=e.contact_id AND c.user_id=e.user_id WHERE e.user_id=$1 AND e.status='sent' ORDER BY e.completed_at DESC LIMIT 100",[userId]);
}
