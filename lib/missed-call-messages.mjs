import {humanizeCharacterText,HUMAN_VOICE_RULES,affiliationRule} from './human-voice.mjs';
import { sql, transaction, uid } from '../backend/src/db.mjs';
import { ask } from '../backend/src/ai.mjs';
import {withAutonomousScope} from './autonomous-ai-budget.mjs';
import {characterContext} from './character-intelligence.mjs';
import {worldPresentMoment,PRESENT_MOMENT_RULE} from './present-moment.mjs';
import {relevantMemories} from './briefing-relevance.mjs';

// A voicemail is short: two headlines at most, and only the memories about this call.
const VOICEMAIL_NEWS_LIMIT=2,VOICEMAIL_MEMORY_LIMIT=4;
import {realWorldDecisionContext} from './real-world-context.mjs';
import {synthesizeVoicemail,saveSyntheticAudio} from './voice-notes.mjs';
import {parseFollowup,fallbackFollowup,callerSideFollowup} from './voicemail-rules.mjs';
import {STANDING_ORDER_RULES} from './standing-orders.mjs';
import {withDateCheck} from './date-check.mjs';

/** The words a voicemail or text decision would say, for the date check. */
const followupText=raw=>String(raw?.body||raw?.message||'');
/** The same decision with its words corrected. */
const withFollowupText=(raw,text)=>raw?.body!==undefined?{...raw,body:text}:{...raw,message:text};
import {compactCharacterContext} from './prompt-compaction.mjs';
export {parseFollowup,fallbackFollowup} from './voicemail-rules.mjs';
export const outgoingFollowupStatuses=Object.freeze(['missed','declined']);
/** What the notification shows: their words, marked as a voicemail when it is one. */
export function missedCallNotice(body,voicemail){
 const text=String(body||'').replace(/\s+/g,' ').trim();
 return (voicemail?'Voicemail: ':'')+(text||'Left you a message after the missed call.');
}
// Whether to leave a message is the caller's own choice: standing instructions from
// the Chairman weigh on it, and so does how they currently feel about him.
const ORDERS_RULE='standingInstructions (if any) are the Chairman\'s lasting wishes about exactly this kind of moment; '+STANDING_ORDER_RULES+' howYouFeel (if present) is how you currently feel about your job.';

// A provider failure is not a character decision. Leave the job retryable.
/**
 * A voicemail or text after a missed call is a message the Chairman reads, so it uses the
 * same provider order as his own texts (orderForPurpose 'text'). As plain background work it
 * was kept off the one provider reserved for him; on a day every other provider was spent,
 * Omar Haddad's follow-up failed every attempt and would have lapsed unseen. At most one
 * message per missed call and per caller per hour, so it barely touches that allowance.
 */
const FOLLOWUP_PURPOSE='text';
/** A caller leaves a message soon after a missed call or not at all; older misses lapse. */
export const MISSED_CALL_FOLLOWUP_WINDOW_HOURS=6;
/** Someone who left a message this recently does not leave another: people don't fill a voicemail box. */
export const MESSAGE_LEFT_RECENTLY_MINUTES=60;
export async function processMissedCallMessages(limit = 2) {
  // Misses older than the window lapse quietly, so a backlog never arrives weeks late.
  const lapsed=await sql(`UPDATE invites SET followup_state='skipped' WHERE status IN ('missed','declined') AND followup_state='pending'
    AND due_at < now()-($1::int*interval '1 hour') RETURNING followup_attempt_at`,[MISSED_CALL_FOLLOWUP_WINDOW_HOURS]);
  // A lapse after real attempts means no reply could be written in time, not the caller's
  // choice; say so in the logs so it is never silent.
  const failedLapses=lapsed.filter(row=>row.followup_attempt_at).length;
  if(failedLapses)console.warn('Missed-call follow-up lapsed after failed attempts',failedLapses);
  await sql(`UPDATE calls SET followup_state='skipped' WHERE status = ANY($2::text[]) AND followup_state='pending'
    AND coalesce(ended_at,started_at) < now()-($1::int*interval '1 hour')`,[MISSED_CALL_FOLLOWUP_WINDOW_HOURS,outgoingFollowupStatuses]);
  // Only new calls after this feature is enabled; do not flood old inboxes.
  const jobs = await sql(`WITH candidates AS (
    SELECT i.id FROM invites i
    WHERE i.status IN ('missed','declined') AND i.followup_state='pending'
      AND i.due_at<=now()
      AND (i.followup_attempt_at IS NULL OR i.followup_attempt_at < now()-interval '5 minutes')
    ORDER BY i.due_at LIMIT $1 FOR UPDATE SKIP LOCKED
  )
  UPDATE invites i SET followup_attempt_at=now()
  FROM candidates c WHERE i.id=c.id RETURNING i.*`, [limit]);
  for (const job of jobs) {
    try {
      const [contact] = await sql('SELECT id,name,title,company,kind,temperament,agenda,voice_id FROM contacts WHERE id=$1 AND user_id=$2 AND world_id=$3', [job.contact_id,job.user_id,job.world_id]);
      if (!contact) continue;
      // One message an hour from the same person is plenty; the later missed call just shows in Recents.
      const [recent]=await sql("SELECT 1 FROM messages WHERE user_id=$1 AND contact_id=$2 AND direction='incoming' AND channel IN ('voicemail','missed-call') AND created_at>now()-($3::int*interval '1 minute') LIMIT 1",[job.user_id,job.contact_id,MESSAGE_LEFT_RECENTLY_MINUTES]);
      if(recent){await sql("UPDATE invites SET followup_state='skipped' WHERE id=$1 AND user_id=$2 AND followup_state='pending'",[job.id,job.user_id]);continue;}
      const history = await sql('SELECT direction,body FROM messages WHERE user_id=$1 AND contact_id=$2 ORDER BY created_at DESC LIMIT 8',[job.user_id,job.contact_id]);
      const [matter] = job.thread_id ? await sql('SELECT title,summary FROM threads WHERE id=$1 AND user_id=$2 AND contact_id=$3',[job.thread_id,job.user_id,job.contact_id]) : [];
      const [chairman]=await sql('SELECT name FROM users WHERE id=$1',[job.user_id]);
      const chairmanName=chairman?.name||'Chairman';
      const externalContext=await realWorldDecisionContext(job.user_id,VOICEMAIL_NEWS_LIMIT);
      const intelligence=await characterContext(job.user_id,contact.id,externalContext);
      const presentNow=await worldPresentMoment(job.user_id);
      const raw = await withAutonomousScope(job.user_id,'missed-call-followup',()=>withDateCheck(note=>ask(
        'You are '+contact.name+', '+contact.title+', the caller. '+affiliationRule(contact)+' The recipient is Chairman '+chairmanName+'. The Chairman did not answer your incoming call. You are leaving a short voicemail or text TO HIM, speaking in your own first-person identity, the way people really leave voicemails (for example "Hi, it’s '+contact.name.split(' ')[0]+'. Tried to catch you about ... Call me back when you can."). Do not start with "Chairman '+chairmanName+'"; use his name or title at most once. Never greet yourself. '+HUMAN_VOICE_RULES+' Never say you missed his call: he missed your incoming call. Speak about this call’s reason (call.reason); history is background only, never the subject. Use only the supplied call reason and history. Do not invent names, phone numbers, contact details, promises, deadlines, facts or completed actions. No phone numbers. Keep a voicemail under 200 characters. '+ORDERS_RULE+' Return only JSON {leaveMessage:boolean,mode:"text"|"voicemail",body:string}.'+note,
        JSON.stringify({now:presentNow,presentMomentRule:PRESENT_MOMENT_RULE,caller:{name:contact.name,title:contact.title,company:contact.company,temperament:contact.temperament,agenda:contact.agenda},recipient:{name:chairmanName,title:'Chairman'},call:{direction:'incoming',subject:job.subject,reason:job.preview,status:job.status},matter,history:history.reverse(),ownPsychology:intelligence.psychology,ownMemories:relevantMemories(compactCharacterContext(intelligence,externalContext).memories,[job.subject,job.preview].join(' '),VOICEMAIL_MEMORY_LIMIT),standingInstructions:intelligence.standingOrders,howYouFeel:intelligence.feelings,externalContext:compactCharacterContext(intelligence,externalContext).external}),
        {json:true,fallback:null,purpose:FOLLOWUP_PURPOSE}
      ),{now:presentNow,textOf:followupText,withText:withFollowupText}));
      const parsed=parseFollowup(raw,{callerName:contact.name});
      const decision=parsed||(raw?.leaveMessage===true?fallbackFollowup({recipientName:chairmanName,recipientTitle:'Chairman',reason:job.preview,callDirection:'incoming',callerName:contact.name}):null);
      if (!decision) continue;
      // The caller rang him, so the message says they tried to reach him, never "missed your call".
      if(decision.leaveMessage)decision.body=humanizeCharacterText(callerSideFollowup(decision.body),{speakerName:contact.name,channel:decision.mode==='voicemail'?'voicemail':'chat'});
      const audio=decision.leaveMessage&&decision.mode==='voicemail'?await synthesizeVoicemail(decision.body,contact):null;
      await transaction(async q => {
        const [current] = await q("SELECT id FROM invites WHERE id=$1 AND user_id=$2 AND status IN ('missed','declined') AND followup_state='pending' FOR UPDATE",[job.id,job.user_id]);
        if (!current) return;
        if (decision.leaveMessage) {
          const inserted=await q("INSERT INTO messages(id,user_id,world_id,contact_id,direction,channel,body,source_invite_id) VALUES($1,$2,$3,$4,'incoming',$5,$6,$7) ON CONFLICT DO NOTHING RETURNING id",[uid(),job.user_id,job.world_id,job.contact_id,audio?'voicemail':'missed-call',decision.body,job.id]);
          if(inserted.length&&audio)await saveSyntheticAudio(q,inserted[0].id,job.user_id,audio);
          if(inserted.length)await q('INSERT INTO events(id,user_id,world_id,contact_id,kind,title,body) VALUES($1,$2,$3,$4,$5,$6,$7)',[uid(),job.user_id,job.world_id,job.contact_id,'missed-call-message','Missed call message · '+contact.name,missedCallNotice(decision.body,!!audio)]);
        }
        await q('UPDATE invites SET followup_state=$1 WHERE id=$2 AND user_id=$3',[decision.leaveMessage?'sent':'skipped',job.id,job.user_id]);
      });
    } catch (error) {
      console.warn('Missed-call follow-up deferred',error.code||error.name);
    }
  }
  // If the Chairman called an unavailable contact, that contact may also leave a
  // contextual follow-up. This is a separate durable queue from unanswered inbound calls.
  const outgoing=await sql(`WITH candidates AS (
    SELECT c.id FROM calls c WHERE c.status=ANY($2::text[]) AND c.followup_state='pending'
      AND (c.followup_attempt_at IS NULL OR c.followup_attempt_at<now()-interval '5 minutes')
    ORDER BY c.ended_at LIMIT $1 FOR UPDATE SKIP LOCKED
  ) UPDATE calls c SET followup_attempt_at=now() FROM candidates x WHERE c.id=x.id RETURNING c.*`,[limit,outgoingFollowupStatuses]);
  for(const job of outgoing){
   try{
    const [contact]=await sql('SELECT id,name,title,company,kind,temperament,agenda,voice_id FROM contacts WHERE id=$1 AND user_id=$2 AND world_id=$3',[job.contact_id,job.user_id,job.world_id]);
    if(!contact)continue;
    const history=await sql('SELECT direction,body FROM messages WHERE user_id=$1 AND contact_id=$2 ORDER BY created_at DESC LIMIT 8',[job.user_id,job.contact_id]);
    const [chairman]=await sql('SELECT name FROM users WHERE id=$1',[job.user_id]);
    const chairmanName=chairman?.name||'Chairman';
    const externalContext=await realWorldDecisionContext(job.user_id,VOICEMAIL_NEWS_LIMIT);
    const intelligence=await characterContext(job.user_id,contact.id,externalContext);
    const presentNow=await worldPresentMoment(job.user_id);
    const raw=await withAutonomousScope(job.user_id,'missed-call-followup',()=>withDateCheck(note=>ask(
     'You are '+contact.name+', '+contact.title+'. '+affiliationRule(contact)+' The Chairman, '+chairmanName+', called you and you did not answer. You are now leaving a message TO THE CHAIRMAN, in your own first-person identity, the way people really return a missed call (for example "Sorry I missed you, I was in a meeting. What did you need?"). Acknowledge that you missed his call, not that he missed yours. Use his name or title at most once. Do not greet yourself. '+HUMAN_VOICE_RULES+' Do not invent a reason, names, phone numbers, contact details, promises or completed actions. Keep a voicemail under 200 characters. '+ORDERS_RULE+' Return only JSON {leaveMessage:boolean,mode:"text"|"voicemail",body:string}.'+note,
     JSON.stringify({now:presentNow,presentMomentRule:PRESENT_MOMENT_RULE,caller:{name:contact.name,title:contact.title,company:contact.company,temperament:contact.temperament,agenda:contact.agenda},recipient:{name:chairmanName,title:'Chairman'},call:{direction:'outgoing',status:job.status,summary:job.summary,transcript:job.transcript},history:history.reverse(),ownPsychology:intelligence.psychology,ownMemories:relevantMemories(compactCharacterContext(intelligence,externalContext).memories,[job.summary,job.transcript].join(' '),VOICEMAIL_MEMORY_LIMIT),standingInstructions:intelligence.standingOrders,howYouFeel:intelligence.feelings,externalContext:compactCharacterContext(intelligence,externalContext).external}),
     {json:true,fallback:null,purpose:FOLLOWUP_PURPOSE}
    ),{now:presentNow,textOf:followupText,withText:withFollowupText}));
    const parsed=parseFollowup(raw,{callerName:contact.name});
    const decision=parsed||(raw?.leaveMessage===true?fallbackFollowup({recipientName:chairmanName,recipientTitle:'Chairman',callDirection:'outgoing'}):null);
    if(!decision)continue;
    if(!decision.leaveMessage){
     await transaction(async q=>{await q("UPDATE calls SET followup_state='skipped' WHERE id=$1 AND user_id=$2 AND followup_state='pending'",[job.id,job.user_id]);});
     continue;
    }
    const body=humanizeCharacterText(decision.body,{speakerName:contact.name,channel:decision.mode==='voicemail'?'voicemail':'chat'});
    const audio=decision.mode==='voicemail'?await synthesizeVoicemail(body,contact):null;
    await transaction(async q=>{
     const current=(await q("SELECT id FROM calls WHERE id=$1 AND user_id=$2 AND status=ANY($3::text[]) AND followup_state='pending' FOR UPDATE",[job.id,job.user_id,outgoingFollowupStatuses]))[0];
     if(!current)return;
     const inserted=await q("INSERT INTO messages(id,user_id,world_id,contact_id,direction,channel,body,source_call_id) VALUES($1,$2,$3,$4,'incoming',$5,$6,$7) ON CONFLICT DO NOTHING RETURNING id",[uid(),job.user_id,job.world_id,job.contact_id,audio?'voicemail':'missed-call',body,job.id]);
     if(inserted.length&&audio)await saveSyntheticAudio(q,inserted[0].id,job.user_id,audio);
     if(inserted.length)await q('INSERT INTO events(id,user_id,world_id,contact_id,kind,title,body) VALUES($1,$2,$3,$4,$5,$6,$7)',[uid(),job.user_id,job.world_id,job.contact_id,'missed-call-message','Missed call message · '+contact.name,missedCallNotice(body,!!audio)]);
     await q("UPDATE calls SET followup_state='sent' WHERE id=$1 AND user_id=$2",[job.id,job.user_id]);
    });
   }catch(error){console.warn('Outgoing missed-call follow-up deferred',error.code||error.name);}
  }
}
