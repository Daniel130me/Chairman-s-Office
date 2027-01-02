import {one,sql,uid,transaction} from '../backend/src/db.mjs';
import {startColleagueCall,resolveColleagueRecipient} from './colleague-calls.mjs';
import {createCalendarEvent,CalendarConflictError} from './calendar-events.mjs';
import {extractTimeCandidates,parseMeetingTime} from './calendar-intents.mjs';
import {waitingOnYouReply} from './human-voice.mjs';
export function isMeetingProposalText(value){
 const text=String(value||'');
 const meeting=/\b(meet|meeting|appointment|calendar|schedule|discuss|talk|call)\b/i.test(text);
 const genuineOffer=/\b(?:i can make time|i(?:'|’)m available|i am available|available at|available on|my calendar (?:is )?(?:clear|open)|calendar is clear|what works (?:best )?for your schedule|whichever suits|let me know which (?:slot|time) works|i can do|i(?:'|’)m free|i am free|happy to meet|i have time)\b/i.test(text);
 return meeting&&genuineOffer;
}
function proposalPriority(text){return /\b(urgent|quickly|immediately|deadline|before|signed contract|offers? expire|time[- ]sensitive)\b/i.test(text)?'high':'normal';}
export function proposalAgenda(text){
 const value=String(text||'').replace(/[\u00a0\u202f]/g,' ').replace(/\*\*/g,'').trim();
 if(/\bBerlin offers\b/i.test(value))return 'Urgent discussion about the Berlin offers and the potential talent implications';
 const discussed=value.match(/\b(?:discuss(?:ing)?|talk(?:ing)? about|explor(?:e|ing))\s+(.+?)(?:[.!?]|$)/i);
 if(discussed)return ('Discuss '+discussed[1].trim()).slice(0,400);
 const subject=value.match(/\b(?:meeting|call|discussion)\s+(?:about|regarding)\s+(.+?)(?:[.!?]|$)/i);
 if(subject)return subject[1].trim().slice(0,400);
 return 'Agenda to be agreed with attendees';
}
/** Days a meeting request waits for the Chairman before it lapses, as in any real calendar. */
export const MEETING_REQUEST_EXPIRY_DAYS=7;
/**
 * A request for "tomorrow morning" or "this afternoon" is stale long before a week is up
 * (seen live: Farah's "tomorrow morning" from Dec 31 still waiting on Jan 2). Such requests
 * lapse after this many days; a real person would have moved on or asked again.
 */
export const SHORT_NOTICE_REQUEST_EXPIRY_DAYS=2;
/** Days a lapsed request stays in the Calendar as past and unanswered, counted from when it was sent. */
export const LAPSED_REQUEST_VISIBLE_DAYS=14;
/** Words that tie a request to the next day or so (Postgres regex, word-bounded). */
export const SHORT_NOTICE_PATTERN='\\m(today|tonight|tomorrow|this (morning|afternoon|evening))\\M';
// The Chief of Staff arranges other people's meetings; her messages about them are
// coordination, not requests to meet her, so they never become meeting requests.
const COORDINATOR_TITLE='Chief of Staff';

export async function recordMeetingProposalFromMessage(userId,worldId,contactId,messageId,body){
 if(!isMeetingProposalText(body))return null;
 const [sender]=await sql('SELECT title FROM contacts WHERE id=$1 AND user_id=$2',[contactId,userId]);
 if(!sender||sender.title===COORDINATOR_TITLE)return null;
 return transaction(async q=>{
  const [proposal]=await q(`INSERT INTO meeting_proposals(id,user_id,world_id,contact_id,source_message_id,proposal_text,agenda,priority)
   VALUES($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT(user_id,source_message_id) DO NOTHING RETURNING *`,
   [uid(),userId,worldId,contactId,messageId,String(body).slice(0,2000),proposalAgenda(body),proposalPriority(body)]);
  if(!proposal)return (await q('SELECT * FROM meeting_proposals WHERE user_id=$1 AND source_message_id=$2',[userId,messageId]))[0]||null;
  const [contact]=await q('SELECT name FROM contacts WHERE id=$1 AND user_id=$2',[contactId,userId]);
  await q('INSERT INTO events(id,user_id,world_id,contact_id,kind,title,body) VALUES($1,$2,$3,$4,$5,$6,$7)',[
   uid(),userId,worldId,contactId,'meeting-proposal-received','Meeting proposal from '+(contact?.name||'an executive'),String(body).slice(0,500)
  ]);
  return proposal;
 });
}
// When the request was sent (its message), not when it was recorded: requests found later
// by the sync are recorded late, and must not live longer for it.
const SENT_AT='coalesce((SELECT m.created_at FROM messages m WHERE m.id=p.source_message_id AND m.user_id=p.user_id),p.created_at)';
// Weekday names, in Postgres dow order (Sunday=0).
const WEEKDAYS=['sunday','monday','tuesday','wednesday','thursday','friday','saturday'];
/**
 * Words that put a named weekday beyond the coming week, or pin it to a date: "next Tuesday",
 * "Tuesday 12 Jan", "5/1". Such requests keep the week-long expiry. Over-matching ("next
 * steps", "I may be free") only lets a request live longer, never shorter.
 */
export const BEYOND_THIS_WEEK_PATTERN='\\m(next|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\M|\\d{1,2}/\\d{1,2}';
// Days from the sending day to the latest weekday the request names, 1 to 7 (the same
// weekday means a week on). NULL when it names none.
const DAYS_TO_LAST_NAMED_WEEKDAY='greatest('+WEEKDAYS.map((day,dow)=>`CASE WHEN p.proposal_text ~* '\\m${day}\\M' THEN (${dow}-extract(dow FROM ${SENT_AT})::int+6)%7+1 END`).join(',')+')';
export async function syncMeetingProposals(userId){
 // Requests he never answered lapse, so the calendar only shows live ones: after a week,
 // after SHORT_NOTICE_REQUEST_EXPIRY_DAYS when they named "tomorrow" and the like, once the
 // last weekday they named has passed, or as soon
 // as the same person has sent a newer request. One statement, since this runs on every state read.
 await sql(`UPDATE meeting_proposals p SET status='expired',updated_at=now() WHERE p.user_id=$1 AND p.status IN ('awaiting-chairman','needs-chairman')
  -- Once Amara has come back with their times (needs-chairman), the week runs from her report.
  AND ((CASE WHEN p.status='needs-chairman' THEN greatest(${SENT_AT},p.updated_at) ELSE ${SENT_AT} END)<now()-($2::int*interval '1 day')
   -- The times in the request itself only count while it still waits on his first answer:
   -- after Amara's call, the live times are in her report, not in this text.
   OR (p.status='awaiting-chairman' AND ${SENT_AT}<now()-($3::int*interval '1 day') AND p.proposal_text ~* $4)
   -- "Thursday morning or Friday afternoon" with no date: gone once the last named day has passed.
   OR (p.status='awaiting-chairman' AND p.proposal_text !~* $5 AND (${SENT_AT})::date+${DAYS_TO_LAST_NAMED_WEEKDAY}+1<=now()::date)
   -- Compared by when each message was sent, since requests can be recorded out of order.
   OR EXISTS(SELECT 1 FROM meeting_proposals n JOIN messages nm ON nm.id=n.source_message_id AND nm.user_id=n.user_id
    JOIN messages pm ON pm.id=p.source_message_id AND pm.user_id=p.user_id
    WHERE n.user_id=p.user_id AND n.contact_id=p.contact_id AND n.id<>p.id
    AND n.status IN ('awaiting-chairman','needs-chairman','coordinating','scheduled') AND nm.created_at>pm.created_at))`,
  [userId,MEETING_REQUEST_EXPIRY_DAYS,SHORT_NOTICE_REQUEST_EXPIRY_DAYS,SHORT_NOTICE_PATTERN,BEYOND_THIS_WEEK_PATTERN]);
 const messages=await sql(`SELECT m.id,m.world_id,m.contact_id,m.body FROM messages m
  WHERE m.user_id=$1 AND m.direction='incoming' AND m.channel IN ('chat','email')
  AND m.created_at>now()-($2::int*interval '1 day')
  AND NOT EXISTS (SELECT 1 FROM meeting_proposals p WHERE p.user_id=m.user_id AND p.source_message_id=m.id)
  ORDER BY m.created_at DESC LIMIT 250`,[userId,MEETING_REQUEST_EXPIRY_DAYS]);
 let inserted=0;
 for(const message of messages){
  if(!isMeetingProposalText(message.body))continue;
  const result=await recordMeetingProposalFromMessage(userId,message.world_id,message.contact_id,message.id,message.body);
  if(result?.status==='awaiting-chairman')inserted++;
 }
 return inserted;
}
export async function meetingProposalSnapshot(userId){
 const proposals=await sql(`SELECT p.*,${SENT_AT} AS sent_at,c.name AS contact_name,c.title AS contact_title,e.starts_at AS scheduled_start
  FROM meeting_proposals p JOIN contacts c ON c.id=p.contact_id AND c.user_id=p.user_id
  LEFT JOIN calendar_events e ON e.id=p.scheduled_event_id AND e.user_id=p.user_id
  WHERE p.user_id=$1 AND (p.status NOT IN ('scheduled','declined','expired')
   -- A request whose time has gone stays in view as past and unanswered, as an old invite
   -- does on a phone, unless the same person has since sent a newer one.
   OR (p.status='expired' AND ${SENT_AT}>now()-($2::int*interval '1 day')
    AND NOT EXISTS(SELECT 1 FROM meeting_proposals n JOIN messages nm ON nm.id=n.source_message_id AND nm.user_id=n.user_id
     JOIN messages pm ON pm.id=p.source_message_id AND pm.user_id=p.user_id
     WHERE n.user_id=p.user_id AND n.contact_id=p.contact_id AND n.id<>p.id AND nm.created_at>pm.created_at)))
  ORDER BY (p.status='expired'),CASE p.priority WHEN 'high' THEN 0 ELSE 1 END,p.created_at DESC LIMIT 80`,[userId,LAPSED_REQUEST_VISIBLE_DAYS]);
 return proposals.filter(p=>isMeetingProposalText(p.proposal_text)).map(p=>({...p,lapsed:p.status==='expired',agenda:proposalAgenda(p.proposal_text)})).slice(0,40);
}
export async function chooseMeetingProposalSlot(user,proposalId,optionText){
 const proposal=await one('SELECT * FROM meeting_proposals WHERE id=$1 AND user_id=$2',[proposalId,user.id]);
 if(!proposal)throw new Error('Meeting proposal unavailable.');
 if(proposal.status==='scheduled')throw new Error('This meeting already has a confirmed invitation.');
 if(proposal.status==='coordinating')throw new Error('Amara is already coordinating this proposal. Wait for her report before changing the selected time.');
 const world=await one('SELECT timezone FROM worlds WHERE id=$1 AND user_id=$2',[proposal.world_id,user.id]);
 if(!world)throw new Error('The Chairman’s Office world is unavailable.');
 const slot=parseMeetingTime(String(optionText||''),proposal.proposal_text,world.timezone||'Africa/Lagos',new Date());
 const errors={
  'missing-time':'Choose one of the proposed times shown.',
  'ambiguous-time':'Choose only one proposed time.',
  'missing-date':'I could not identify the date. Choose one of the listed date-and-time options.',
  'ambiguous-date':'The proposed date is ambiguous. Ask Amara to clarify it before booking.',
  'past-date':'That proposed time has already passed. Ask for a new option.',
  'invalid-date':'The proposed date is invalid.',
  'invalid-timezone':'The proposed timezone is invalid.'
 };
 if(slot.error)throw new Error(errors[slot.error]||'I could not interpret that meeting time safely.');
 const updated=await one(`UPDATE meeting_proposals SET chairman_preferred_start_at=$3,chairman_preferred_timezone=$4,
  chairman_preferred_timezone_label=$5,updated_at=now()
  WHERE id=$1 AND user_id=$2 AND status IN ('awaiting-chairman','needs-chairman') RETURNING *`,
  [proposal.id,user.id,slot.startAt,slot.timezone,slot.timezoneLabel]);
 if(!updated)throw new Error('This proposal is no longer awaiting your selection.');
 return {proposalId:proposal.id,startAt:slot.startAt,timezone:slot.timezone,timezoneLabel:slot.timezoneLabel};
}
export async function coordinateMeetingProposal(user,proposalId){
 const proposal=await one('SELECT * FROM meeting_proposals WHERE id=$1 AND user_id=$2',[proposalId,user.id]);
 if(!proposal)throw new Error('Meeting proposal unavailable.');
 if(proposal.status==='scheduled')return {alreadyScheduled:true};
 if(proposal.status==='coordinating'){
  const prior=await one('SELECT id,status FROM colleague_calls WHERE user_id=$1 AND meeting_proposal_id=$2 ORDER BY started_at DESC LIMIT 1',[user.id,proposal.id]);
  if(prior)return {alreadyCoordinating:true,call:prior};
 }
 const world=await one('SELECT * FROM worlds WHERE id=$1 AND user_id=$2',[proposal.world_id,user.id]);
 const amara=await one("SELECT id,name FROM contacts WHERE user_id=$1 AND world_id=$2 AND title='Chief of Staff' ORDER BY created_at LIMIT 1",[user.id,proposal.world_id]);
 const other=await one('SELECT id,name FROM contacts WHERE id=$1 AND user_id=$2',[proposal.contact_id,user.id]);
 if(!world||!amara||!other)throw new Error('Amara or the meeting participant is unavailable.');
 // A lapsed request: the times they offered, and any he picked, have gone. Amara asks for new ones.
 const lapsed=proposal.status==='expired';
 if(lapsed){
  await sql('UPDATE meeting_proposals SET chairman_preferred_start_at=NULL,chairman_preferred_timezone=NULL,chairman_preferred_timezone_label=NULL WHERE id=$1 AND user_id=$2',[proposal.id,user.id]);
  proposal.chairman_preferred_start_at=null;
 }
 const preferred=proposal.chairman_preferred_start_at
  ?'The Chairman has selected '+new Date(proposal.chairman_preferred_start_at).toISOString()+' ('+(proposal.chairman_preferred_timezone_label||proposal.chairman_preferred_timezone||world.timezone)+') as his preferred slot. Ask '+other.name+' to confirm this exact slot; do not substitute another time without the Chairman’s approval.'
  :'The Chairman has not selected a time yet. Ask '+other.name+' for exact date, start-time, timezone and duration options. Do not choose or book a slot on the Chairman’s behalf. Report the options to the Chairman so he can choose.';
 const reason='The Chairman has asked you to coordinate a meeting with '+other.name+'. Original proposal: '+proposal.proposal_text+'. '+(lapsed?'The times in it have passed without a reply, so ask for new ones. ':'')+'Agenda: '+(proposal.agenda||'Business discussion')+'. '+preferred+' Do not invent availability. If the other person cannot accept the preferred slot, report their alternatives and wait for the Chairman.';
 const result=await startColleagueCall({userId:user.id,worldId:world.id,callerId:amara.id,recipientLabel:other.name,reason,reportToChairman:true,meetingProposalId:proposal.id,operationKey:'meeting-proposal:'+proposal.id+':'+(proposal.chairman_preferred_start_at?new Date(proposal.chairman_preferred_start_at).toISOString():'options')+(lapsed?':after-'+new Date(proposal.updated_at).toISOString():'')});
 await sql("UPDATE meeting_proposals SET status='coordinating',updated_at=now() WHERE id=$1 AND user_id=$2 AND status<>'scheduled'",[proposal.id,user.id]);
 return {call:result.call,conversation:result.conversation,caller:amara.name,recipient:other.name};
}
/** Messages back in the conversation that can settle who "her" or "him" means. */
export const RECENT_FOR_REFERENCE=4;
/**
 * The pending proposal whose person is named in the last few messages, when exactly one
 * is: the Chairman saying "with her" right after Amara talked about Ruth means Ruth. Pure.
 */
export function proposalInConversation(pending,history=[]){
 const recent=history.slice(-RECENT_FOR_REFERENCE).map(m=>String(m.body||'').toLowerCase()).join(' ');
 const named=pending.filter(p=>{
  const full=String(p.contact_name||'').toLowerCase(),first=full.split(/\s+/)[0];
  return full&&(recent.includes(full)||(first.length>2&&new RegExp('\\b'+first.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'\\b').test(recent)));
 });
 return named.length===1?named[0]:null;
}
/**
 * Whether a message to the Chief of Staff asks for a meeting to be set up. "Schedule
 * another time with her" and "reschedule" count: a scheduling verb with a meeting word or
 * a time word ("another time", "a slot", "a date"), or a call at one specific time. Pure.
 */
export function asksToSchedule(body,hasSpecificTime=false){
 const text=String(body||'');
 return (/\b(schedule|reschedule|book|arrange|set up|put|add|coordinate)\b/i.test(text)&&/\b(meeting|call|appointment|discussion|calendar|time|slot|date)\b/i.test(text))
  ||/\b(?:find|fix)\s+(?:a|another|a new|the)?\s*(?:slot|time|date)\b/i.test(text)
  ||/\breschedule\b/i.test(text)||(/\b(call|phone)\b/i.test(text)&&hasSpecificTime);
}
export async function handleChiefOfStaffCalendarRequest({user,world,contact,history,body,outgoingId}){
 if(contact?.title!=='Chief of Staff')return null;
 const asksOnlyForChairmanCallback=/\b(?:call|phone)\s+(?:me|the chairman|chairman)\b/i.test(body)&&!(/\b(?:call|phone|ring|speak to|talk to|contact|reach)\s+(?!(?:me|the chairman|chairman)\b)[a-z]/i.test(body));
 if(asksOnlyForChairmanCallback)return null;
 const hasSpecificTime=extractTimeCandidates(body).length===1&&/\b(today|tomorrow|day after tomorrow|monday|tuesday|wednesday|thursday|friday|saturday|sunday|20\d{2}-\d{2}-\d{2})\b/i.test(body);
 const explicitMeeting=asksToSchedule(body,hasSpecificTime);
 const followUpIntent=/\b(call|phone|tell|confirm|works|choose|prefer|available|availability)\b/i.test(body);
 const statusQuestion=/\b(?:calendar|calender|invitation|invite|meeting)\b/i.test(body)&&/\b(?:already|yet|updated|booked|sent|status|have you|did you)\b/i.test(body);
 if(!explicitMeeting&&!followUpIntent&&!hasSpecificTime&&!statusQuestion)return null;
 const target=await resolveColleagueRecipient(user.id,world.id,body,contact.id);
 let proposal=null;
 if(target.contact){
  proposal=await one("SELECT * FROM meeting_proposals WHERE user_id=$1 AND contact_id=$2 AND status IN ('awaiting-chairman','needs-chairman','coordinating') ORDER BY created_at DESC LIMIT 1",[user.id,target.contact.id]);
 }else{
  const pending=await sql(`SELECT p.*,c.name AS contact_name FROM meeting_proposals p JOIN contacts c ON c.id=p.contact_id AND c.user_id=p.user_id
   WHERE p.user_id=$1 AND p.contact_id<>$2 AND p.status IN ('awaiting-chairman','needs-chairman','coordinating') ORDER BY p.created_at DESC LIMIT 5`,[user.id,contact.id]);
  // "With her": the one pending person the conversation was just about.
  const chosen=pending.length===1?pending[0]:proposalInConversation(pending,history);
  if(chosen){
   proposal=chosen;
   target.contact={id:chosen.contact_id,name:chosen.contact_name};
  }else if(pending.length>1)return {reply:waitingOnYouReply(pending.map(p=>p.contact_name))};
 }
 if(!target.contact){
  if(!explicitMeeting)return null;
  return {reply:target.ambiguous?'I found more than one person matching that name or role. Please give me the full name.':'Who should I set the meeting up with? A name or role is enough.'};
 }
 if(statusQuestion&&!explicitMeeting&&!hasSpecificTime){
  const booked=target.contact?await one("SELECT p.id FROM meeting_proposals p JOIN calendar_events e ON e.id=p.scheduled_event_id AND e.user_id=p.user_id WHERE p.user_id=$1 AND p.contact_id=$2 AND p.status='scheduled' AND e.starts_at>=now() ORDER BY e.starts_at LIMIT 1",[user.id,target.contact.id]):null;
  return {reply:booked?'Yes, it’s confirmed and in your calendar.':'Not yet. They haven’t confirmed the time, so nothing is in your calendar yet.'};
 }
 if(!proposal&&!explicitMeeting)return null;
 if(!proposal){
  proposal=await one(`INSERT INTO meeting_proposals(id,user_id,world_id,contact_id,source_message_id,proposal_text,agenda,priority)
   VALUES($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT(user_id,source_message_id) DO NOTHING RETURNING *`,
   [uid(),user.id,world.id,target.contact.id,outgoingId,String(body).slice(0,2000),proposalAgenda(body),proposalPriority(body)]);
  if(!proposal)proposal=await one('SELECT * FROM meeting_proposals WHERE user_id=$1 AND source_message_id=$2',[user.id,outgoingId]);
 }
 if(!proposal)return {reply:'Something went wrong on my side, so I haven’t reached out to them yet. Can you send that again?'};
 const timeCandidates=extractTimeCandidates(body);
 if(timeCandidates.length>1)return {reply:'I can sort that. Which exact day and time should I put to '+target.contact.name+'?'};
 let preferred=null;
 if(timeCandidates.length===1){
  preferred=parseMeetingTime(body,proposal.proposal_text,world.timezone,new Date());
  if(preferred.error==='past-date')return {reply:'That time has already passed. What new day and time should I give '+target.contact.name+'?'};
  if(preferred.error==='missing-date'||preferred.error==='ambiguous-date')return {reply:'Got the time. Which date do you mean, so I can confirm it with '+target.contact.name+'?'};
  if(preferred.error)return {reply:'Can you give me one clear day, time and timezone? Then I’ll confirm it.'};
  await sql('UPDATE meeting_proposals SET chairman_preferred_start_at=$3,chairman_preferred_timezone=$4,chairman_preferred_timezone_label=$5,updated_at=now() WHERE id=$1 AND user_id=$2',[proposal.id,user.id,preferred.startAt,preferred.timezone,preferred.timezoneLabel]);
  proposal={...proposal,chairman_preferred_start_at:preferred.startAt,chairman_preferred_timezone:preferred.timezone,chairman_preferred_timezone_label:preferred.timezoneLabel};
 }
 if(proposal.status==='coordinating'){
  return {reply:preferred?'I’ve passed your preferred time to '+target.contact.name+'. Once they confirm it, I’ll put it in your calendar.':'I’m already talking to '+target.contact.name+' about it. I’ll come back to you with their times.'};
 }
 const preferredInstruction=preferred
  ?'The Chairman’s preferred slot is '+preferred.startAt+' ('+preferred.timezoneLabel+'). Ask '+target.contact.name+' to confirm this exact time. Do not substitute another slot without the Chairman’s approval.'
  :'The Chairman has not selected a time yet. Ask '+target.contact.name+' for exact date, time, timezone and duration options, then report them to the Chairman. Do not book or choose a time on his behalf.';
 const reason='The Chairman asked me to coordinate a meeting with '+target.contact.name+'. Original request: '+proposal.proposal_text+'. Agenda: '+(proposal.agenda||'Business discussion')+'. '+preferredInstruction+' Do not invent availability.';
 const result=await startColleagueCall({userId:user.id,worldId:world.id,callerId:contact.id,recipientLabel:target.contact.name,reason,reportToChairman:true,meetingProposalId:proposal.id,operationKey:'chief-calendar:'+outgoingId});
 await sql("UPDATE meeting_proposals SET status='coordinating',updated_at=now() WHERE id=$1 AND user_id=$2",[proposal.id,user.id]);
 return {reply:'I’ll speak to '+target.contact.name+' and '+(preferred?'confirm your time with them':'get their available times')+'. Nothing goes in your calendar until it’s agreed.'};
}
