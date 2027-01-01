import {sql,one,uid,transaction} from '../backend/src/db.mjs';
import {ask,backgroundWaitingForCapacity} from '../backend/src/ai.mjs';
import {callTurnProblem,retryNote,HARD_PROBLEMS} from './call-turn-rules.mjs';
import {worldPresentMoment,PRESENT_MOMENT_RULE} from './present-moment.mjs';
import {dateIssue,dateProblem,fixWeekdays,datesIn,WRONG_WEEKDAY} from './date-check.mjs';
import {isPublicHoliday,countryOf} from './important-dates.mjs';
import {parseFollowup,fallbackFollowup} from './voicemail-rules.mjs';
import {enqueueCharacterMemory,characterContext} from './character-intelligence.mjs';
import {characterPsychologyContext} from './character-psychology.mjs';
import {publicBehavioralCues,INFLUENCE_RULES} from './character-psychology-rules.mjs';
import {HttpError} from './validation.mjs';
import {createCalendarEvent,CalendarConflictError,describeCalendarEvent} from './calendar-events.mjs';
import {colleagueCallReportText,humanizeCharacterText,HUMAN_VOICE_RULES} from './human-voice.mjs';
import {parseMeetingTime,isMeetingAcceptance,extractTimeCandidates} from './calendar-intents.mjs';
import {deliverInvitePush} from './push.mjs';
import {realWorldDecisionContext} from './real-world-context.mjs';
import {withDirectAiScope} from './autonomous-ai-budget.mjs';
const clean=(value,max=200)=>typeof value==='string'?value.trim().slice(0,max):'';
/** Longest spoken line kept from a call; room for a few offered slots with their times. */
export const LINE_MAX=600;
/** A spoken line, cut at the end of a sentence (or a word) when too long, never mid-word. */
export function spokenLine(value){
 const text=typeof value==='string'?value.trim():'';
 if(text.length<=LINE_MAX)return text;
 const cut=text.slice(0,LINE_MAX),sentence=Math.max(cut.lastIndexOf('. '),cut.lastIndexOf('? '),cut.lastIndexOf('! '),cut.lastIndexOf('\n'));
 if(sentence>LINE_MAX/2)return cut.slice(0,sentence+1).trim();
 return cut.slice(0,cut.lastIndexOf(' ')).trim()+'…';
}
export function callAvailability(availability){
 if(!availability||availability==='available')return 'available';
 return availability==='declined'?'declined':'missed';
}
export function parseCallDialogue(raw){
 if(!raw||!['completed','declined'].includes(raw.outcome))return null;
 if(raw.outcome==='declined')return {outcome:'declined',turns:[]};
 if(!Array.isArray(raw.turns)||raw.turns.length<2||raw.turns.length>4)return null;
 const turns=raw.turns.map((t,i)=>({speaker:t?.speaker,body:spokenLine(t?.body)}));
 if(turns.some((t,i)=>t.speaker!==(i%2===0?'caller':'recipient')||!t.body))return null;
 return {outcome:'completed',turns};
}
export async function queueColleagueCall(q,{world,conversation,speaker,recipient,reason,reportToChairman=false,meetingProposalId=null,operationKey=null,dueAt=null}){
 const body=clean(reason,500);if(!body||speaker.id===recipient.id)return false;
 const key=clean(operationKey,240)||('colleague-call:'+conversation.id+':'+new Date().toISOString().slice(0,13));
 const inserted=await q(`INSERT INTO colleague_calls(id,user_id,world_id,conversation_id,caller_id,recipient_id,reason,operation_key,report_to_chairman,meeting_proposal_id,due_at)
 VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) ON CONFLICT(user_id,operation_key) DO NOTHING RETURNING id`,
 [uid(),world.user_id,world.id,conversation.id,speaker.id,recipient.id,body,key,reportToChairman===true,meetingProposalId||null,dueAt||null]);
 return !!inserted.length;
}
export async function resolveColleagueRecipient(userId,worldId,label,excludeId=null){
 const contacts=await sql('SELECT id,name,title,company FROM contacts WHERE user_id=$1 AND world_id=$2 ORDER BY name',[userId,worldId]);
 const normalise=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
 const text=normalise(label);
 if(!text)return {contact:null,ambiguous:false};
 const eligible=contacts.filter(person=>person.id!==excludeId);
 const full=eligible.filter(person=>{const name=normalise(person.name);return name&&text.includes(name);});
 if(full.length===1)return {contact:full[0],ambiguous:false};
 if(full.length>1)return {contact:null,ambiguous:true};
 const words=text.split(' ');
 const nameMatches=eligible.filter(person=>{
  const tokens=normalise(person.name).split(' ').filter(token=>token.length>2&&token!=='the');
  return tokens.some(token=>words.includes(token));
 });
 if(nameMatches.length===1)return {contact:nameMatches[0],ambiguous:false};
 if(nameMatches.length>1)return {contact:null,ambiguous:true};
 const roleMatches=eligible.filter(person=>{const title=normalise(person.title);return title&&text.includes(title);});
 if(roleMatches.length===1)return {contact:roleMatches[0],ambiguous:false};
 if(roleMatches.length>1)return {contact:null,ambiguous:true};
 const aliases=['cfo','coo','ceo','general counsel','chief of staff','board chair'];
 const matches=eligible.filter(person=>{
  const title=normalise(person.title);
  return aliases.some(alias=>text.includes(alias)&&title.includes(alias));
 });
 return matches.length===1?{contact:matches[0],ambiguous:false}:{contact:null,ambiguous:matches.length>1};
}
export async function startColleagueCall({userId,worldId,callerId,recipientLabel,reason,reportToChairman=false,meetingProposalId=null,operationKey=null}){
 const world=await one('SELECT * FROM worlds WHERE id=$1 AND user_id=$2',[worldId,userId]);
 const caller=await one('SELECT * FROM contacts WHERE id=$1 AND user_id=$2 AND world_id=$3',[callerId,userId,worldId]);
 if(!world||!caller)throw new Error('The calling executive is unavailable.');
 const resolved=await resolveColleagueRecipient(userId,worldId,recipientLabel,callerId);
 if(!resolved.contact)throw new Error(resolved.ambiguous?'More than one colleague matches that name or role. Please use a full name.':'That colleague could not be found in the executive directory.');
 const recipient=resolved.contact;
 if(recipient.id===caller.id)throw new Error('Choose another colleague; an executive cannot call themselves.');
 const cleanReason=clean(reason,500);
 if(!cleanReason)throw new Error('Explain what the colleague call should cover.');
 const key=clean(operationKey,240)||('delegated-colleague-call:'+uid());
 return transaction(async q=>{
  const [existing]=await q('SELECT * FROM colleague_calls WHERE user_id=$1 AND operation_key=$2',[userId,key]);
  if(existing){
   const [conversation]=await q('SELECT * FROM world_conversations WHERE id=$1 AND user_id=$2',[existing.conversation_id,userId]);
   return {call:existing,conversation,caller,recipient,alreadyExists:true};
  }
  const threadId=uid(),conversationId=uid();
  const priority=/urgent|quickly|immediately|deadline|before|risk|crisis/i.test(cleanReason)?'high':'normal';
  const title=('Call · '+caller.name+' ↔ '+recipient.name).slice(0,140);
  await q('INSERT INTO threads(id,user_id,world_id,contact_id,title,category,summary,priority,status) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)',[
   threadId,userId,worldId,caller.id,title,'network',cleanReason,priority,'open'
  ]);
  const [conversation]=await q('INSERT INTO world_conversations(id,user_id,world_id,thread_id,title) VALUES($1,$2,$3,$4,$5) RETURNING *',[
   conversationId,userId,worldId,threadId,caller.name+' ↔ '+recipient.name+' · '+cleanReason.slice(0,75)
  ]);
  for(const person of [caller,recipient])await q('INSERT INTO world_conversation_participants(user_id,conversation_id,contact_id) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',[userId,conversationId,person.id]);
  await queueColleagueCall(q,{world,conversation,speaker:caller,recipient,reason:cleanReason,reportToChairman,meetingProposalId,operationKey:key});
  const [call]=await q('SELECT * FROM colleague_calls WHERE user_id=$1 AND operation_key=$2',[userId,key]);
  await q('INSERT INTO events(id,user_id,world_id,contact_id,kind,title,body) VALUES($1,$2,$3,$4,$5,$6,$7)',[
   uid(),userId,worldId,caller.id,'colleague-call-requested',caller.name+' will call '+recipient.name,cleanReason
  ]);
  return {call,conversation,caller,recipient,alreadyExists:false};
 });
}
export function acceptedMeetingSlot(turns,reason,proposal,timezone){
 const recipientIndex=turns.findIndex(turn=>turn.speaker==='recipient'&&isMeetingAcceptance(turn.body));
 if(recipientIndex<0)return null;
 const callerConfirmation=turns.slice(recipientIndex+1).find(turn=>turn.speaker==='caller'&&/\b(that works|confirmed|i will put|i'll put|i will schedule|i'll schedule|i will confirm|i'll confirm|book it|i will reserve|i'll reserve|i have it|i've got it)\b/i.test(turn.body));
 if(!callerConfirmation)return null;
 const preferred=proposal?.chairman_preferred_start_at;
 if(!preferred)return null;
 const context=[reason,proposal?.proposal_text||'',...turns.map(turn=>turn.body)].join(' ');
 const recipientText=turns[recipientIndex].body;
 let slot;
 if(!extractTimeCandidates(recipientText).length){
  slot={startAt:new Date(preferred).toISOString(),timezone:proposal.chairman_preferred_timezone||timezone||'UTC',timezoneLabel:proposal.chairman_preferred_timezone_label||proposal.chairman_preferred_timezone||timezone||'UTC'};
 }else{
  slot=parseMeetingTime(recipientText,context,timezone||'UTC',new Date());
 }
 if(!slot||slot.error)return null;
 return Math.abs(new Date(slot.startAt).getTime()-new Date(preferred).getTime())<=60000?slot:null;
}
/**
 * The line of theirs worth quoting to the Chairman: the one that names the most dates
 * (the times they offered), or their last line when none names a date. Pure.
 */
export function reportQuote(recipientTurns=[]){
 let best=null,bestDates=0;
 for(const turn of recipientTurns){
  const dates=datesIn(turn.body).length;
  if(dates>bestDates){best=turn;bestDates=dates;}
 }
 return (best||recipientTurns.at(-1))?.body||'';
}
async function deliverColleagueCallReport(call,caller,recipient,turns,outcome,followup,proposal,calendarEvent,calendarIssue){
 // The full dialogue stays in the colleague conversation; the Chairman gets a short human note.
 const recipientTurns=turns.filter(turn=>turn.speaker!=='caller');
 const body=colleagueCallReportText({
  recipientName:recipient.name,outcome,followupLeft:Boolean(followup),
  recipientLastWords:reportQuote(recipientTurns),
  meeting:{requested:Boolean(proposal),confirmedAt:calendarEvent?describeCalendarEvent(calendarEvent):null,issue:calendarEvent?null:calendarIssue}
 }).slice(0,3500);
 const invite=await transaction(async q=>{
  const [prior]=await q('SELECT id FROM messages WHERE user_id=$1 AND client_message_key=$2 LIMIT 1',[call.user_id,call.id]);
  if(!prior){
   const [message]=await q("INSERT INTO messages(id,user_id,world_id,contact_id,direction,channel,body,client_message_key) VALUES($1,$2,$3,$4,'incoming','chat',$5,$6) ON CONFLICT DO NOTHING RETURNING id",[
    uid(),call.user_id,call.world_id,caller.id,body,call.id
   ]);
   if(message){
    await q('UPDATE contacts SET last_contact_at=now() WHERE id=$1 AND user_id=$2',[caller.id,call.user_id]);
    await q('INSERT INTO events(id,user_id,world_id,contact_id,kind,title,body) VALUES($1,$2,$3,$4,$5,$6,$7)',[
     uid(),call.user_id,call.world_id,caller.id,'colleague-call-reported','Call report from '+caller.name,body.slice(0,500)
    ]);
   }
  }
  const [created]=await q(`INSERT INTO invites(id,user_id,world_id,contact_id,thread_id,kind,subject,preview,due_at,schedule_key)
   VALUES($1,$2,$3,$4,$5,'network',$6,$7,now(),$8) ON CONFLICT(user_id,schedule_key) DO NOTHING RETURNING id`,[
   uid(),call.user_id,call.world_id,caller.id,null,'Incoming call · '+caller.name,body.slice(0,240),'colleague-call-report:'+call.id
  ]);
  if(created)return created;
  return (await q('SELECT id FROM invites WHERE user_id=$1 AND schedule_key=$2',[call.user_id,'colleague-call-report:'+call.id]))[0]||null;
 });
 if(invite?.id)await deliverInvitePush(invite.id).catch(error=>console.warn('Colleague call report push deferred',error.name||'error'));
}

// Colleague calls the Chairman asked for (texts, call tools, meeting coordination,
// handoffs). Matched on operation_key, which every creator sets.
const CHAIRMAN_CALL_KEYS='^(chairman-message|vapi-colleague|handoff|meeting-proposal|chief-calendar):';

const contextPerson=p=>({name:p.name,title:p.title,company:p.company,temperament:p.temperament,availability:p.availability,expertise:p.expertise||[]});
// Colleague calls stay text between the people on them: no audio is synthesized
// (nobody listens in, and it would cost on every line). Existing recordings remain readable.
async function recordMessage(q,call,sender,recipient,body,channel,turnIndex=0){
 const id=uid();
 await q('INSERT INTO world_conversation_messages(id,user_id,world_id,conversation_id,sender_contact_id,recipient_contact_id,sender_name,body,channel,source_colleague_call_id,call_turn_index,created_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,clock_timestamp())',[id,call.user_id,call.world_id,call.conversation_id,sender.id,recipient.id,sender.name,body,channel,call.id,turnIndex]);
 // A call is remembered once per person after it ends (see rememberColleagueCall);
 // a voicemail or missed-call note is a single message and is remembered on its own.
 if(channel==='call-transcript')return;
 await enqueueCharacterMemory(q,{userId:call.user_id,worldId:call.world_id,contactId:sender.id,sourceType:'colleague-call',sourceId:id,context:{channel,message:body,recipient:recipient.name,conversationId:call.conversation_id}});
 await enqueueCharacterMemory(q,{userId:call.user_id,worldId:call.world_id,contactId:recipient.id,sourceType:'colleague-call',sourceId:id,context:{channel,message:body,sender:sender.name,conversationId:call.conversation_id}});
}

/** One memory job per person for a whole call, instead of two per spoken line. */
async function rememberColleagueCall(q,call,caller,recipient,turns){
 if(!turns.length)return;
 const transcript=turns.map(turn=>(turn.speaker==='caller'?caller.name:recipient.name)+': '+turn.body);
 for(const [self,other] of [[caller,recipient],[recipient,caller]]){
  await enqueueCharacterMemory(q,{userId:call.user_id,worldId:call.world_id,contactId:self.id,sourceType:'colleague-call',sourceId:call.id+':'+self.id,
   context:{channel:'call',with:other.name+', '+other.title,reason:call.reason,transcript,conversationId:call.conversation_id}});
 }
}
// Reconstruct finalization from persisted call data; a crash after dialogue
// commit must not strand the calendar or report. Each downstream write is idempotent.
export async function recoverColleagueCallFollowups(userId){
 const [call]=await sql(`WITH due AS (SELECT id FROM colleague_calls WHERE user_id=$1 AND status IN ('completed','declined','missed','failed') AND (report_to_chairman OR meeting_proposal_id IS NOT NULL) AND followup_processed_at IS NULL AND followup_attempts<8 AND (followup_attempt_at IS NULL OR followup_attempt_at<now()-interval '5 minutes') ORDER BY ended_at LIMIT 1 FOR UPDATE SKIP LOCKED) UPDATE colleague_calls c SET followup_attempt_at=now(),followup_attempts=followup_attempts+1 FROM due WHERE c.id=due.id RETURNING c.*`,[userId]);
 if(!call)return false;
 const people=await sql('SELECT * FROM contacts WHERE user_id=$1 AND world_id=$2 AND id=ANY($3::uuid[])',[userId,call.world_id,[call.caller_id,call.recipient_id]]);
 const caller=people.find(p=>p.id===call.caller_id),recipient=people.find(p=>p.id===call.recipient_id);
 if(!caller||!recipient)throw Error('Call participant unavailable');
 const proposal=call.meeting_proposal_id?await one('SELECT * FROM meeting_proposals WHERE id=$1 AND user_id=$2 AND world_id=$3',[call.meeting_proposal_id,userId,call.world_id]):null;
 const world=await one('SELECT timezone FROM worlds WHERE id=$1 AND user_id=$2',[call.world_id,userId]);
 const messages=await sql('SELECT sender_contact_id,body,channel,call_turn_index FROM world_conversation_messages WHERE user_id=$1 AND world_id=$2 AND source_colleague_call_id=$3 ORDER BY call_turn_index NULLS LAST,created_at,id',[userId,call.world_id,call.id]);
 const turns=messages.filter(m=>m.channel==='call-transcript').map(m=>({speaker:m.sender_contact_id===caller.id?'caller':'recipient',body:m.body}));
 const followup=messages.some(m=>['colleague-voicemail','missed-call'].includes(m.channel));
 const outcome=call.status;
 let calendarEvent=null,calendarIssue='';
   if(proposal&&proposal.status==='scheduled'&&proposal.scheduled_event_id){calendarEvent=await one('SELECT * FROM calendar_events WHERE id=$1 AND user_id=$2',[proposal.scheduled_event_id,userId]);}
   else if(proposal){
    const slot=outcome==='completed'&&messages.filter(m=>m.channel==='call-transcript').every(m=>m.call_turn_index!==null)?acceptedMeetingSlot(turns,call.reason,proposal,world?.timezone):null;
    if(!slot){
     calendarIssue=outcome!=='completed'?'we didn’t actually speak':proposal.chairman_preferred_start_at?'they didn’t confirm your time, so tell me another one and I’ll go back to them':'I have their available times, you just need to pick one';
    }
    if(slot){
     try{
      const created=await createCalendarEvent({userId,worldId:call.world_id,attendeeIds:[recipient.id],title:('Meeting with '+recipient.name+' · '+String(proposal.agenda||'Business discussion')).slice(0,140),agenda:proposal.agenda||proposal.proposal_text,startsAt:slot.startAt,durationMinutes:30,timezone:slot.timezone,timezoneLabel:slot.timezoneLabel,status:'confirmed',source:'colleague-call',sourceContactId:recipient.id,sourceMessageId:proposal.source_message_id,coordinatorContactId:caller.id,idempotencyKey:'colleague-call:'+call.id});
      calendarEvent=created.event;
     }catch(error){calendarIssue=error instanceof CalendarConflictError?'the time we agreed clashes with '+error.conflictTitle+', so I need another slot':'I couldn’t save the invitation, so I’ll need to try again';}
    }
    await sql(calendarEvent?"UPDATE meeting_proposals SET status='scheduled',scheduled_event_id=$3,updated_at=now() WHERE id=$1 AND user_id=$2 AND status<>'scheduled'":"UPDATE meeting_proposals SET status='needs-chairman',updated_at=now() WHERE id=$1 AND user_id=$2 AND status IN ('coordinating','awaiting-chairman','needs-chairman')",calendarEvent?[proposal.id,userId,calendarEvent.id]:[proposal.id,userId]);
   }
   if(call.report_to_chairman)await deliverColleagueCallReport(call,caller,recipient,turns,outcome,followup,proposal,calendarEvent,calendarIssue);
 await sql('UPDATE colleague_calls SET followup_processed_at=now() WHERE id=$1 AND user_id=$2',[call.id,userId]);
 return true;
}

// Each turn is generated by the speaking individual with only their own
// private character context. The other speaker receives the actual spoken
// turns, never the other individual's private deliberation.
// Each speaker still gets only their own private context (privacy between
// characters), but bounded: the full lists made every turn a multi-thousand-token
// request that free and rate-limited providers rejected (Groq HTTP 413).
const DIALOGUE_LIMITS=Object.freeze({memories:8,goals:3,history:8,realWorld:4});

/** A spoken line with a clear weekday slip corrected in place ("Tuesday 2 Jan" → "Tuesday 5 Jan"). */
function fixLineWeekdays(result,today){
 if(result?.choice!=='speak'||dateProblem(spokenLine(result.body),today)!==WRONG_WEEKDAY)return result;
 const fixed=fixWeekdays(spokenLine(result.body),today);
 if(!fixed||dateProblem(fixed,today))return result;
 console.warn('[Call] weekday corrected');
 return {...result,body:fixed};
}
export async function independentCallDialogue({caller,recipient,context,externalContext,userId,provider=ask,loadContext=characterContext,now=null,region=null}){
 // Public holidays where the world is, so slots avoid them (lib/important-dates.mjs).
 const isHoliday=day=>isPublicHoliday(countryOf(region),day);
 // Today's date and time, so offered slots are real future dates ("next Tuesday" is 5 January, not 12 December).
 const moment=now||await worldPresentMoment(userId);
 const today=new Date();
 const turns=[];
 const participants=[caller,recipient];
 const own=await Promise.all(participants.map(p=>loadContext(userId,p.id,externalContext)));
 for(let i=0;i<4;i++){
  const index=i%2,person=participants[index],other=participants[1-index],speaker=index?'recipient':'caller';
  const input={now:moment,speaker:contextPerson(person),other:contextPerson(other),ownPsychology:own[index].psychology,ownMemories:(own[index].memories||[]).slice(0,DIALOGUE_LIMITS.memories),ownGoals:(own[index].goals||[]).slice(0,DIALOGUE_LIMITS.goals),ownRelationships:own[index].relationships?.filter(r=>r.contact_id===other.id),matter:context.matter,reason:context.reason,lateCall:context.lateCall,history:context.history,spokenTurns:turns,meetingProposal:context.meetingProposal,externalContext};
  const prompt=HUMAN_VOICE_RULES+' '+PRESENT_MOMENT_RULE+' The input field now is the present date and time: every date you offer or accept must be after it, with its correct weekday.'+' '+LATE_CALL_RULE+' This is a live phone call between two colleagues: talk the way people actually talk on the phone. Speak only as this person in the current call. You may decline at the recipient’s first turn. Use your own evidence and professional judgment, not the other character’s private reasoning. Do not reveal confidential or restricted information. A meeting is a proposal until mutually agreed; if a Chairman preferred slot is supplied, the recipient may accept or refuse that exact slot, and the caller must explicitly confirm it on the following turn. If not supplied, offer exact options, never book on the Chairman’s behalf. Never invent completed work or financial or external facts. Return JSON {choice:"speak"|"decline",body:"",continue:boolean}. Body max 200 characters. '+INFLUENCE_RULES;
  let result=fixLineWeekdays(await provider(prompt,JSON.stringify(input),{json:true,fallback:null}),today);
  // A line that greets the speaker by their own name or parrots an earlier line is
  // written once more with the problem named (lib/call-turn-rules.mjs).
  const problem=result?.choice==='speak'?callTurnProblem(spokenLine(result.body),person.name,turns.map(t=>t.body),today,isHoliday):null;
  if(problem){
   // The reason only, never the words: shows on real traffic which check is failing.
   console.warn('[Call] line rewritten',speaker,i,problem);
   result=fixLineWeekdays(await provider(prompt+retryNote(problem,person.name,other.name),JSON.stringify(input),{json:true,fallback:null}),today);
   const again=result?.choice==='speak'?callTurnProblem(spokenLine(result.body),person.name,turns.map(t=>t.body),today,isHoliday):null;
   if(HARD_PROBLEMS.includes(again)){console.warn('[Call] line rejected',speaker,i,again,dateIssue(spokenLine(result.body),today)?.phrase||'');return null;}
   if(again)console.warn('[Call] line kept despite',speaker,i,again);
  }
  if(result?.choice==='decline'&&i===1)return {outcome:'declined',turns:[]};
  // Later in the call, "decline" (or no line) after a full exchange means nothing more to
  // say: the call ends with what was said, rather than being thrown away.
  if(i>=2&&turns.length>=2&&(result?.choice==='decline'||(result?.choice==='speak'&&!spokenLine(result.body))))break;
  // No answer at all before anyone has spoken is an AI outage, not a failed conversation.
  if(!result&&!turns.length){console.warn('[Call] AI silent before the first line');throw Object.assign(new Error('AI gave no answer'),{code:'AI_SILENT'});}
  if(result?.choice!=='speak'||!spokenLine(result.body)){console.warn('[Call] no usable line',speaker,i,result?.choice||(result?'no choice':'no answer'));return null;}
  turns.push({speaker,body:humanizeCharacterText(spokenLine(result.body),{speakerName:person.name,channel:'voice'})});
  if(i>=1&&i%2===1&&!context.meetingProposal&&result.continue!==true)break;
 }
 return parseCallDialogue({outcome:'completed',turns});
}

/** Holds one colleague conversation (or the message left when nobody answers). */
async function processOneColleagueCall(userId,call,provider){
   const people=await sql('SELECT * FROM contacts WHERE user_id=$1 AND world_id=$2 AND id=ANY($3::uuid[])',[userId,call.world_id,[call.caller_id,call.recipient_id]]);
   const caller=people.find(p=>p.id===call.caller_id),recipient=people.find(p=>p.id===call.recipient_id);
   const matter=await one('SELECT t.title,t.summary,t.status FROM world_conversations c JOIN threads t ON t.id=c.thread_id AND t.user_id=c.user_id WHERE c.id=$1 AND c.user_id=$2 AND c.world_id=$3',[call.conversation_id,userId,call.world_id]);
   const proposal=call.meeting_proposal_id?await one('SELECT * FROM meeting_proposals WHERE id=$1 AND user_id=$2',[call.meeting_proposal_id,userId]):null;
   const world=await one('SELECT timezone,region FROM worlds WHERE id=$1 AND user_id=$2',[call.world_id,userId]);
   if(!caller||!recipient||!matter||matter.status!=='open'){
    await sql("UPDATE colleague_calls SET status='failed',ended_at=now() WHERE id=$1 AND user_id=$2 AND status='pending'",[call.id,userId]);return;
   }
   const history=await sql('SELECT sender_name,body,channel FROM world_conversation_messages WHERE user_id=$1 AND conversation_id=$2 ORDER BY created_at DESC LIMIT $3',[userId,call.conversation_id,DIALOGUE_LIMITS.history]);
   const externalContext=await realWorldDecisionContext(userId,DIALOGUE_LIMITS.realWorld);
   const [callerPsychology,recipientPsychology]=await Promise.all([characterPsychologyContext(userId,caller.id,{externalContext}),characterPsychologyContext(userId,recipient.id,{externalContext})]);
   const context={caller:{...contextPerson(caller),behavior:callerPsychology?publicBehavioralCues(callerPsychology):null},recipient:{...contextPerson(recipient),behavior:recipientPsychology?publicBehavioralCues(recipientPsychology):null},matter,reason:call.reason,lateCall:callTiming(call),history:history.reverse(),realWorldContext:externalContext,meetingProposal:proposal?{proposalText:proposal.proposal_text,agenda:proposal.agenda,priority:proposal.priority,chairmanPreferredStartAt:proposal.chairman_preferred_start_at,chairmanPreferredTimezone:proposal.chairman_preferred_timezone}:null};
   let outcome=callAvailability(recipient.availability),turns=[],followup=null;
   if(outcome==='available'){
    const parsed=await independentCallDialogue({caller,recipient,context,externalContext,userId,provider,region:world?.region});
    if(!parsed)throw Error('Colleague dialogue unavailable');
    outcome=parsed.outcome;turns=parsed.turns;
   }
   if(outcome!=='completed'){
    const raw=await provider(
     'You are '+caller.name+', the caller. The recipient is '+recipient.name+', '+recipient.title+'. The recipient did not answer your incoming call. Leave a brief message TO THE RECIPIENT, speaking as yourself. '+HUMAN_VOICE_RULES+' Address the recipient by their name or title. Never greet yourself by your own name or claim to be another person. Use only the supplied call reason and history. '+LATE_CALL_RULE+' Do not invent phone numbers, facts, promises or completed actions. Keep under 200 characters. Return JSON {leaveMessage:boolean,mode:"text"|"voicemail",body:string}.',
     JSON.stringify({...context,outcome}),
     {json:true,fallback:null}
    );
    const parsed=parseFollowup(raw,{callerName:caller.name});
    const decision=parsed||(raw?.leaveMessage===true?fallbackFollowup({recipientName:recipient.name,recipientTitle:recipient.title,reason:call.reason,callDirection:'incoming',callerName:caller.name}):null);
    if(!decision)throw Error('Colleague follow-up unavailable');
    if(decision.leaveMessage)followup={body:humanizeCharacterText(decision.body,{speakerName:caller.name,channel:decision.mode==='voicemail'?'voicemail':'chat'}),mode:decision.mode};
   }
   let saved=false;
   await transaction(async q=>{
    const [lock]=await q("SELECT id FROM colleague_calls WHERE id=$1 AND user_id=$2 AND status='pending' AND attempts=$3 FOR UPDATE",[call.id,userId,call.attempts]);if(!lock)return;
    const [current]=await q("SELECT id FROM world_conversations WHERE id=$1 AND user_id=$2 AND status='open' FOR UPDATE",[call.conversation_id,userId]);if(!current){await q("UPDATE colleague_calls SET status='failed',ended_at=now() WHERE id=$1 AND user_id=$2",[call.id,userId]);return;}
    for(const [turnIndex,turn] of turns.entries()){const sender=turn.speaker==='caller'?caller:recipient;await recordMessage(q,call,sender,sender.id===caller.id?recipient:caller,turn.body,'call-transcript',turnIndex);}
    await rememberColleagueCall(q,call,caller,recipient,turns);
    if(followup)await recordMessage(q,call,caller,recipient,followup.body,followup.mode==='voicemail'?'colleague-voicemail':'missed-call');
    await q("UPDATE colleague_calls SET status=$3,ended_at=now() WHERE id=$1 AND user_id=$2",[call.id,userId,outcome]);
    if(turns.length||followup)await q('UPDATE world_conversations SET last_message_at=now(),updated_at=now() WHERE id=$1 AND user_id=$2',[call.conversation_id,userId]);
    await q('INSERT INTO events(id,user_id,world_id,contact_id,kind,title,body) VALUES($1,$2,$3,$4,$5,$6,$7)',[uid(),userId,call.world_id,caller.id,'colleague-call-'+outcome,caller.name+' called '+recipient.name,call.reason+(followup?' · A follow-up message was left.':'')]);
    saved=true;
   });
   // Finalization is recovered separately from the committed transcript.

}

/** How long a call may keep waiting for AI capacity before it is given up. */
export const CAPACITY_PATIENCE_HOURS=24;
/**
 * When the AI answers nothing at all: how long to keep trying, and how far apart.
 * The same patience as waiting for capacity, so a booked call is not dropped hours
 * before other background work gives up just because the providers were silent.
 */
export const AI_SILENT_PATIENCE_HOURS=CAPACITY_PATIENCE_HOURS,AI_SILENT_RETRY_MINUTES=30;

/** A booked call this many minutes past its agreed time is treated as running late. */
export const LATE_CALL_MINUTES=15;
/**
 * How late a booked call is running, for the two people on it to acknowledge. Pure.
 * Null for a call with no agreed time, or one that starts within LATE_CALL_MINUTES of it.
 * reasonWrittenAt dates the call's reason, which can hold words like "tomorrow".
 */
export function callTiming(call,now=Date.now()){
 const due=Date.parse(call?.due_at||'');
 if(!Number.isFinite(due))return null;
 const minutesLate=Math.floor((now-due)/60_000);
 if(minutesLate<LATE_CALL_MINUTES)return null;
 const written=Date.parse(call?.started_at||'');
 return {agreedFor:new Date(due).toISOString(),minutesLate,reasonWrittenAt:Number.isFinite(written)?new Date(written).toISOString():null};
}
/** Prompt rule for a late call: open as people do when a call slips, never with a stale time. */
export const LATE_CALL_RULE='If lateCall is present, this call is happening later than the two of you agreed (agreedFor, minutesLate late). The caller acknowledges that briefly and naturally, as people do when a call slips, and neither of you speaks of the agreed time as if it were still ahead. Relative words in the reason such as today or tomorrow were written at reasonWrittenAt, not now: restate any time against the present moment.';
/** True when a silent-AI try should be given back rather than counted. Pure. */
export function retrySilentCall(call,now=Date.now()){
 return now-Date.parse(call.due_at||call.started_at)<AI_SILENT_PATIENCE_HOURS*3600_000;
}
/** True when the last try came back empty only because every provider was resting. */
function waitingForCapacity(call,now=Date.now()){
 return backgroundWaitingForCapacity(now)&&now-Date.parse(call.due_at||call.started_at)<CAPACITY_PATIENCE_HOURS*3600_000;   // a booked call waits from when it was due
}

export async function processColleagueCalls(userId,provider=ask){
 await sql("UPDATE colleague_calls SET status='failed',ended_at=now() WHERE user_id=$1 AND status='pending' AND attempts>=5 AND attempted_at<now()-interval '5 minutes'",[userId]);
 const calls=await sql(`WITH due AS (SELECT id FROM colleague_calls WHERE user_id=$1 AND status='pending' AND attempts<5 AND (due_at IS NULL OR due_at<=now()) AND (attempted_at IS NULL OR attempted_at<now()-interval '5 minutes') ORDER BY (operation_key ~ '${CHAIRMAN_CALL_KEYS}') DESC,started_at LIMIT 1 FOR UPDATE SKIP LOCKED)
 UPDATE colleague_calls c SET attempted_at=now(),attempts=attempts+1 FROM due WHERE c.id=due.id RETURNING c.*`,[userId]);
 for(const call of calls){
  // A call the Chairman asked for is his request, not autonomous activity: it runs
  // even when the autonomy budget is paused or spent.
  const forChairman=new RegExp(CHAIRMAN_CALL_KEYS).test(call.operation_key||'');
  const scoped=forChairman?fn=>withDirectAiScope(userId,fn,{background:true}):fn=>fn();
  // A call he asked for is routed like his own calls (Groq first, Cloudflare when Groq
  // runs out): as background work it had no capacity left by the afternoon, so every
  // such call failed.
  const callProvider=forChairman?(system,prompt,options={})=>provider(system,prompt,{...options,purpose:'conversation'}):provider;
  try{
   await scoped(()=>processOneColleagueCall(userId,call,callProvider));

  }catch(error){
   console.warn('Colleague call deferred',error.code||error.name);
   // Waiting for the budget or for AI capacity is not a failed try: give the try back,
   // for up to CAPACITY_PATIENCE_HOURS, so a call is not abandoned because providers were busy.
   if(error.code==='AUTONOMY_LIMIT'||waitingForCapacity(call)){await sql("UPDATE colleague_calls SET attempts=greatest(0,attempts-1) WHERE id=$1 AND user_id=$2 AND status='pending' AND attempts=$3",[call.id,userId,call.attempts]);continue;}
   // The AI answered nothing: try again later, spaced out, for up to AI_SILENT_PATIENCE_HOURS,
   // so a booked call still happens once the providers recover.
   if(error.code==='AI_SILENT'&&retrySilentCall(call)){await sql("UPDATE colleague_calls SET attempts=greatest(0,attempts-1),attempted_at=now()+($4::int*interval '1 minute') WHERE id=$1 AND user_id=$2 AND status='pending' AND attempts=$3",[call.id,userId,call.attempts,AI_SILENT_RETRY_MINUTES-5]);continue;}
   if(call.attempts>=5)await transaction(async q=>{
    const rows=await q("UPDATE colleague_calls SET status='failed',ended_at=now() WHERE id=$1 AND user_id=$2 AND status='pending' AND attempts=$3 RETURNING id",[call.id,userId,call.attempts]);if(rows.length)await q('INSERT INTO events(id,user_id,world_id,contact_id,kind,title,body) VALUES($1,$2,$3,$4,$5,$6,$7)',[uid(),userId,call.world_id,call.caller_id,'colleague-call-failed','Colleague call could not complete',call.reason+' · AI service unavailable after retries.']);
   });
  }
 }
 await recoverColleagueCallFollowups(userId);
}
export async function readColleagueAudio(userId,messageId){
 const row=await one('SELECT a.audio FROM colleague_call_audio a JOIN world_conversation_messages m ON m.id=a.message_id AND m.user_id=a.user_id WHERE a.message_id=$1 AND a.user_id=$2 AND a.audio IS NOT NULL',[messageId,userId]);
 if(!row)throw new HttpError(404,'Recording unavailable.');
 return new Response(row.audio,{headers:{'Content-Type':'audio/wav','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
}
export async function colleagueCallSnapshot(userId){return sql('SELECT * FROM colleague_calls WHERE user_id=$1 ORDER BY started_at DESC LIMIT 200',[userId]);}
