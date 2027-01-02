import {compactCharacterContext} from './prompt-compaction.mjs';
import {humanizeCharacterText,HUMAN_VOICE_RULES,CALL_REASON_RULE,CALL_REASON_MAX,affiliationRule} from './human-voice.mjs';
import {clipText} from './event-notifications.mjs';
import {sql,one,transaction,uid} from '../backend/src/db.mjs';
import {worldPresentMoment,PRESENT_MOMENT_RULE} from './present-moment.mjs';
import {ask,backgroundWaitingForCapacity} from '../backend/src/ai.mjs';
import {localTime,isQuiet} from './schedule.mjs';
import {isWorldNight,INTERNAL_CHATTER_GAP_MS} from './world-rhythm.mjs';
import {queueColleagueCall,colleagueCallSnapshot} from './colleague-calls.mjs';
import {characterContext,enqueueCharacterMemory} from './character-intelligence.mjs';
import {INFLUENCE_RULES} from './character-psychology-rules.mjs';
import {nextConversationParticipant,nextGroupTurn,groupChatText,earlierGroupAnswersRule,GROUP_MIN,GROUP_MAX} from './world-conversation-rules.mjs';
import {realWorldDecisionContext} from './real-world-context.mjs';
import {syncMeetingProposals} from './calendar-actions.mjs';
import {relevantMemories} from './briefing-relevance.mjs';
import {parseChatMemory,chatMemoryRows,CHAT_MEMORY_RULES} from './colleague-chat-memory.mjs';

// A chat message between executives carries a small briefing: a few headlines, the
// memories that bear on the matter, and two goals.
const CHAT_NEWS_LIMIT=4,CHAT_MEMORY_LIMIT=6,CHAT_GOAL_LIMIT=2;
function parseMessage(value){
 if(!value||typeof value!=='object'||typeof value.message!=='string')return null;
 const message=humanizeCharacterText(value.message.trim().slice(0,1600),{speakerName:value.speakerName||'',channel:'chat'});
 if(!message)return null;
 return {message,channel:value.channel==='call'?'call':'text',colleagueCallReason:typeof value.colleagueCallReason==='string'?value.colleagueCallReason.trim().slice(0,500):'',needsChairman:value.needsChairman===true,callReason:typeof value.callReason==='string'?clipText(value.callReason,CALL_REASON_MAX):''};
}
async function reserve(userId){
 return transaction(async q=>{
  const w=(await q('SELECT * FROM worlds WHERE user_id=$1 FOR UPDATE',[userId]))[0];
  if(!w)return null;
  // Internal chatter is slow by day and stops at night (docs/game-style-decision-layer.md).
  if(w.last_communication_at&&Date.now()-new Date(w.last_communication_at).getTime()<INTERNAL_CHATTER_GAP_MS)return null;
  if(w.last_communication_attempt_at&&Date.now()-new Date(w.last_communication_attempt_at).getTime()<5*60*1000)return null;
  const s=(await q('SELECT * FROM settings WHERE user_id=$1',[userId]))[0];
  if(!s)return null;
  if(isWorldNight({timezone:w.timezone,settings:s}))return null;
  const now=localTime(w.timezone);
  const quiet=!!s.quiet_enabled&&isQuiet(now.minute,s.quiet_start,s.quiet_end);
  const thread=(await q(`SELECT t.* FROM threads t LEFT JOIN character_goals g ON g.id=t.character_goal_id AND g.user_id=t.user_id
   WHERE t.user_id=$1 AND t.status='open' AND NOT t.agency_managed AND (t.character_goal_id IS NULL OR g.status='active')
   ORDER BY CASE t.priority WHEN 'high' THEN 0 ELSE 1 END,t.updated_at ASC LIMIT 1`,[userId]))[0];
  if(!thread)return null;
  const first=(await q('SELECT * FROM contacts WHERE id=$1 AND user_id=$2 AND world_id=$3',[thread.contact_id,userId,w.id]))[0];
  if(!first)return null;
  const [goal]=thread.character_goal_id?await q("SELECT target_contact_id FROM character_goals WHERE id=$1 AND user_id=$2 AND contact_id=$3 AND status='active'",[thread.character_goal_id,userId,first.id]):[null];
  const existingParticipants=await q(`SELECT c.* FROM world_conversations v JOIN world_conversation_participants p ON p.conversation_id=v.id AND p.user_id=v.user_id JOIN contacts c ON c.id=p.contact_id AND c.user_id=p.user_id AND c.world_id=v.world_id WHERE v.user_id=$1 AND v.world_id=$2 AND v.thread_id=$3 AND c.id<>$4 ORDER BY p.joined_at,c.id LIMIT 1`,[userId,w.id,thread.id,first.id]);
  const second=existingParticipants[0]||(goal?.target_contact_id
   ?(await q('SELECT * FROM contacts WHERE id=$1 AND user_id=$2 AND world_id=$3 AND id<>$4',[goal.target_contact_id,userId,w.id,first.id]))[0]
   :(await q(`SELECT * FROM contacts WHERE user_id=$1 AND world_id=$2 AND id<>$3
    AND ($4<>'internal' OR kind='internal')
    ORDER BY CASE
      WHEN $4='internal' AND kind='internal' THEN 0
      WHEN $4<>'internal' AND title IN ('Group CFO','Chief of Staff','General Counsel') THEN 0
      WHEN title='Group CFO' THEN 1 ELSE 2 END,
      last_contact_at DESC NULLS LAST,name LIMIT 1`,[userId,w.id,first.id,first.kind]))[0]);
  if(!second)return null;
  let conversation=(await q('INSERT INTO world_conversations(id,user_id,world_id,thread_id,title) VALUES($1,$2,$3,$4,$5) ON CONFLICT(user_id,thread_id) DO UPDATE SET updated_at=now() RETURNING *',[uid(),userId,w.id,thread.id,thread.title]))[0];
  for(const c of [first,second])await q('INSERT INTO world_conversation_participants(user_id,conversation_id,contact_id) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',[userId,conversation.id,c.id]);
  const history=await q('SELECT sender_contact_id,sender_name,body FROM world_conversation_messages WHERE user_id=$1 AND conversation_id=$2 ORDER BY created_at DESC LIMIT 8',[userId,conversation.id]);
  let speaker=first;
  if(history.length){
   const last=history[0];
   if(last.sender_contact_id===first.id)speaker=second;
  }
  const recipient=speaker.id===first.id?second:first;
  await q('UPDATE worlds SET last_communication_attempt_at=now() WHERE id=$1',[w.id]);
  return {world:w,settings:s,thread,first,second,conversation,speaker,recipient,quiet,history:history.reverse()};
 });
}
export async function processAutonomousCommunications(userId){
 await syncMeetingProposals(userId).catch(error=>console.warn('Meeting proposal scan deferred',error.name||'Error'));
 const ctx=await reserve(userId);
 if(!ctx)return false;
 const {world,thread,first,second,conversation,speaker,recipient,history,settings,quiet}=ctx;
 const externalContext=await realWorldDecisionContext(userId,CHAT_NEWS_LIMIT);
 const speakerIntelligence=await characterContext(userId,speaker.id,externalContext),compact=compactCharacterContext(speakerIntelligence,externalContext);
 const matterText=[thread.title,thread.summary,...history.map(h=>h.body)].join(' ');
 // How the speaker sees the recipient. Read from the full records: the compact copy
 // drops contact_id, so filtering it found nobody.
 const towardRecipient=(speakerIntelligence.relationships||[]).filter(r=>r.contact_id===recipient.id)
  .map(({relationship_label,trust,respect,loyalty,tension})=>({relationship_label,trust,respect,loyalty,tension}));
 const raw=await ask(
  HUMAN_VOICE_RULES+' You write one authentic message in an ongoing business conversation between two people. Use the supplied real-world news, weather, currency and macro indicators when they materially change either character’s incentives, risks or timing. When raising a material external risk, mention where you saw it the way people do (for example "Reuters reported this morning that..."); distinguish reports from verified facts and do not invent external developments. Return JSON only: {"message":"...","channel":"text" or "call","colleagueCallReason":"","needsChairman":false,"callReason":""}. Choose call when a nuanced discussion with the other character is genuinely useful; give its concrete reason. Otherwise send text. The message is a short proposed opening, not a claim of a completed call. Speak only as the named speaker. Use only facts in supplied context and conversation. Do not invent financial figures, completed work, external facts or promises. '+CALL_REASON_RULE+' A call to the Chairman is warranted only when a decision, urgent risk or material opportunity genuinely requires the Chairman. Do not create artificial urgency. If no meaningful update exists, return {"message":"","needsChairman":false,"callReason":""}. '+CHAT_MEMORY_RULES+' '+INFLUENCE_RULES,
  JSON.stringify({now:await worldPresentMoment(userId),presentMomentRule:PRESENT_MOMENT_RULE,world:{name:world.name,region:world.region},matter:{title:thread.title,summary:thread.summary,priority:thread.priority},speaker:{name:speaker.name,title:speaker.title,company:speaker.company,temperament:speaker.temperament,agenda:speaker.agenda,psychology:speakerIntelligence.psychology,ownMemories:relevantMemories(compact.memories,matterText,CHAT_MEMORY_LIMIT),ownGoals:(speakerIntelligence.goals||[]).slice(0,CHAT_GOAL_LIMIT),ownRelationshipPerspectives:towardRecipient},recipient:{name:recipient.name,title:recipient.title,company:recipient.company,temperament:recipient.temperament},recentConversation:history,realWorldContext:compact.external}),
  {json:true,fallback:null}
 );
 if(!raw||typeof raw.message!=='string'){const error=Error('AI communication generation unavailable');error.code='AI_COMMUNICATION_UNAVAILABLE';throw error;}
 const decision=parseMessage({...raw,speakerName:speaker.name});
 if(!decision){await sql('UPDATE worlds SET last_communication_at=now() WHERE id=$1 AND user_id=$2',[world.id,userId]);return false;}
 await transaction(async q=>{
  const current=(await q("SELECT id FROM world_conversations WHERE id=$1 AND user_id=$2 AND status='open' FOR UPDATE",[conversation.id,userId]))[0];
  if(!current)return;
  if(decision.channel==='call'&&decision.colleagueCallReason){await queueColleagueCall(q,{world,conversation,speaker,recipient,reason:decision.colleagueCallReason});await q('UPDATE worlds SET last_communication_at=now() WHERE id=$1 AND user_id=$2',[world.id,userId]);return;}
  const messageId=uid();
  await q('INSERT INTO world_conversation_messages(id,user_id,world_id,conversation_id,sender_contact_id,recipient_contact_id,sender_name,body) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',[messageId,userId,world.id,conversation.id,speaker.id,recipient.id,speaker.name,decision.message]);
  // Saved straight from the same answer: no further AI calls (lib/colleague-chat-memory.mjs).
  const memory=parseChatMemory(raw);
  if(memory)for(const m of chatMemoryRows({messageId,speakerId:speaker.id,recipientId:recipient.id,memory})){
   await q(`INSERT INTO character_memories(id,user_id,world_id,contact_id,memory_type,epistemic_status,sensitivity,content,source_type,source_id,confidence,importance,operation_key)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,'colleague-conversation',$9,$10,$11,$12) ON CONFLICT(user_id,operation_key) DO NOTHING`,
   [uid(),userId,world.id,m.contactId,m.memoryType,m.epistemicStatus,m.sensitivity,m.content,messageId,m.confidence,m.importance,m.operationKey]);
  }
  await q('UPDATE world_conversations SET last_message_at=now(),updated_at=now() WHERE id=$1',[conversation.id]);
  await q('UPDATE worlds SET last_communication_at=now() WHERE id=$1 AND user_id=$2',[world.id,userId]);
  await q('INSERT INTO events(id,user_id,world_id,thread_id,contact_id,kind,title,body) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',[uid(),userId,world.id,thread.id,speaker.id,'colleague-message',thread.title,speaker.name+' to '+recipient.name+': '+decision.message]);
  await q('UPDATE contacts SET last_contact_at=now() WHERE id=ANY($1::uuid[])',[ [speaker.id,recipient.id] ]);
  if(decision.needsChairman&&decision.callReason&&!quiet){
   const count=(await q("SELECT count(*)::int n FROM invites WHERE user_id=$1 AND created_at>=now()-interval '24 hours'",[userId]))[0].n;
   if(count<settings.max_daily){
    await q('INSERT INTO invites(id,user_id,world_id,contact_id,thread_id,kind,subject,preview,due_at,schedule_key) VALUES($1,$2,$3,$4,$5,$6,$7,$8,now(),$9) ON CONFLICT(user_id,schedule_key) DO NOTHING',[uid(),userId,world.id,speaker.id,thread.id,'network','Incoming call · '+speaker.name,decision.callReason,'autonomous-call:'+conversation.id+':'+new Date().toISOString().slice(0,13)]);
   }
  }
 });
 return true;
}
export async function sendWorldMessage(user,conversationId,body){
 body=String(body||'').trim().slice(0,2500);
 if(!body)throw new Error('Write a message.');
 const ctx=await transaction(async q=>{
  const c=(await q('SELECT * FROM world_conversations WHERE id=$1 AND user_id=$2 AND status=$3 FOR UPDATE',[conversationId,user.id,'open']))[0];
  if(!c)throw new Error('Conversation unavailable.');
  const participants=await q('SELECT p.contact_id,c.name,c.title,c.company,c.kind,c.temperament FROM world_conversation_participants p JOIN contacts c ON c.id=p.contact_id AND c.user_id=p.user_id WHERE p.user_id=$1 AND p.conversation_id=$2 ORDER BY p.joined_at',[user.id,c.id]);
  if(!participants.length)throw new Error('Conversation has no participants.');
  const chairmanMessageId=uid();
  await q('INSERT INTO world_conversation_messages(id,user_id,world_id,conversation_id,sender_name,body) VALUES($1,$2,$3,$4,$5,$6)',[chairmanMessageId,user.id,c.world_id,c.id,user.name,body]);
  const history=await q('SELECT sender_contact_id,sender_name,body FROM world_conversation_messages WHERE user_id=$1 AND conversation_id=$2 ORDER BY created_at DESC LIMIT 12',[user.id,c.id]);
  await q('UPDATE world_conversations SET last_message_at=now(),updated_at=now() WHERE id=$1',[c.id]);
  return {conversation:c,participants,history:history.reverse(),chairmanMessageId};
 });
 const speaker=nextGroupTurn(ctx.participants,ctx.history)||nextConversationParticipant(ctx.participants,ctx.history);
 if(!speaker)throw new Error('Conversation has no available participant.');
 const reply=await replyInGroup(user.id,{conversation:ctx.conversation,participants:ctx.participants,history:ctx.history,speaker,sourceMessageId:ctx.chairmanMessageId,chairmanName:user.name});
 // The others answer in turn afterwards (processGroupTurns), so his message is not held up.
 return reply?{reply}:{delivery:'saved-no-reply'};
}

/**
 * How a group chat reads like colleagues texting, seen live in the Nadia, Daniel and Tunde
 * group: a second "Happy New Year" hours after the first, a numbered three-point plan, and
 * the commercial chief promising the cash-flow snapshot that is the CFO's job.
 */
export const GROUP_CHAT_RULE='Text the way colleagues do in a group chat: at most four plain, complete sentences, never a numbered or bulleted plan; if you have more points, give the one that matters most. Do not repeat a greeting or seasonal wish already exchanged in this thread. Speak only for your own role: say what you will do, and leave work that belongs to a colleague in the group to them (you may ask them for it).';

/**
 * One person's reply in a group: written in their own voice, saved to the shared
 * thread, and remembered by everyone in it. Returns the reply, or '' when none came.
 * Used for the first answer to the Chairman and for each later turn.
 */
async function replyInGroup(userId,{conversation,participants,history,speaker,sourceMessageId,chairmanName='The Chairman'}){
 const externalContext=await realWorldDecisionContext(userId,10);
 const speakerIntelligence=await characterContext(userId,speaker.contact_id,externalContext),compact=compactCharacterContext(speakerIntelligence,externalContext);
 // Every reply here answers the Chairman's own message, so later turns (run in the
 // background by processGroupTurns) use the same provider route as his texts; otherwise a
 // day when background providers are spent leaves the rest of the group silent.
 const raw=await ask(
  'You are '+speaker.name+', '+speaker.title+' at '+speaker.company+'. '+affiliationRule(speaker)+' Reply in your own voice in a group chat the Chairman is in. '+HUMAN_VOICE_RULES+' Answer the latest message from the Chairman and build on what colleagues already said in the thread rather than repeating it. '+GROUP_CHAT_RULE+' '+earlierGroupAnswersRule(history)+' Keep to facts supplied in the thread and history. Use your own memories and only public or role-authorized internal knowledge shared with you. Each memory identifies its source and access scope. Other characters’ confidential and restricted memories are never available to you. Consider the supplied real-world news, weather, currency and macro indicators when they materially affect the business discussion. Cite the source and date when raising a material risk or opportunity, distinguish reports from verified facts, and challenge an unsafe decision when evidence warrants it. Do not claim an action is complete unless an actual action tool result is supplied. Do not invent data. Return JSON only: {"reply":"..."} '+INFLUENCE_RULES,
  JSON.stringify({now:await worldPresentMoment(userId),presentMomentRule:PRESENT_MOMENT_RULE,chairman:chairmanName,matter:conversation.title,speakerPsychology:speakerIntelligence.psychology,speakerOwnMemories:compact.memories,speakerOwnGoals:speakerIntelligence.goals,speakerOwnRelationshipPerspectives:compact.relationships,participants,history,realWorldContext:compact.external}),
  {json:true,fallback:null,purpose:'text'}
 );
 const reply=typeof raw?.reply==='string'?groupChatText(humanizeCharacterText(raw.reply.trim().slice(0,1600),{speakerName:speaker.name,channel:'chat'})):'';
 if(!reply){
  await transaction(async q=>{
   for(const participant of participants)await enqueueCharacterMemory(q,{userId,worldId:conversation.world_id,contactId:participant.contact_id,sourceType:'group-conversation',sourceId:sourceMessageId,context:{conversationTitle:conversation.title,history,characterReply:null}});
  });
  return '';
 }
 const saved=await transaction(async q=>{
  const still=(await q("SELECT id FROM world_conversations WHERE id=$1 AND user_id=$2 AND status='open' FOR UPDATE",[conversation.id,userId]))[0];
  if(!still)return false;
  const replyId=uid();
  await q('INSERT INTO world_conversation_messages(id,user_id,world_id,conversation_id,sender_contact_id,sender_name,body) VALUES($1,$2,$3,$4,$5,$6,$7)',[replyId,userId,conversation.world_id,conversation.id,speaker.contact_id,speaker.name,reply]);
  const memoryContext={conversationTitle:conversation.title,history,characterReply:{speaker:speaker.name,body:reply}};
  for(const participant of participants)await enqueueCharacterMemory(q,{userId,worldId:conversation.world_id,contactId:participant.contact_id,sourceType:'group-conversation',sourceId:replyId,context:memoryContext});
  await q('UPDATE world_conversations SET last_message_at=now(),updated_at=now() WHERE id=$1',[conversation.id]);
  await q('INSERT INTO events(id,user_id,world_id,kind,title,body) VALUES($1,$2,$3,$4,$5,$6)',[uid(),userId,conversation.world_id,'chairman-group-message',conversation.title,speaker.name+' replied in the group.']);
  return true;
 });
 return saved?reply:'';
}

/** A Chairman message older than this no longer draws replies from the rest of the group. */
const GROUP_TURN_WINDOW_HOURS=2;
/** The least time between two replies in a group, so answers arrive one after another. */
const GROUP_TURN_GAP_SECONDS=90;
/** Groups advanced per engine pass, so one busy pass cannot spend the AI budget. */
const GROUP_TURNS_PER_PASS=2;

/**
 * World engine stage: the rest of a group answers the Chairman in turn. After the
 * first reply (sendWorldMessage), each pass lets the next person who has not yet
 * answered his latest message reply, until everyone has had their turn.
 * Returns how many replies were delivered.
 */
export async function processGroupTurns(userId){
 const due=await sql(`SELECT w.* FROM world_conversations w
  WHERE w.user_id=$1 AND w.status='open'
   AND EXISTS(SELECT 1 FROM world_conversation_messages m WHERE m.user_id=w.user_id AND m.conversation_id=w.id
     AND m.sender_contact_id IS NULL AND m.created_at>now()-($2::int*interval '1 hour'))
   AND coalesce(w.last_message_at,w.created_at)<now()-($3::int*interval '1 second')
  ORDER BY w.last_message_at LIMIT 10`,[userId,GROUP_TURN_WINDOW_HOURS,GROUP_TURN_GAP_SECONDS]);
 let delivered=0;
 for(const conversation of due){
  if(delivered>=GROUP_TURNS_PER_PASS)break;
  const participants=await sql('SELECT p.contact_id,c.name,c.title,c.company,c.kind,c.temperament FROM world_conversation_participants p JOIN contacts c ON c.id=p.contact_id AND c.user_id=p.user_id WHERE p.user_id=$1 AND p.conversation_id=$2 ORDER BY p.joined_at',[userId,conversation.id]);
  const history=(await sql('SELECT id,sender_contact_id,sender_name,body FROM world_conversation_messages WHERE user_id=$1 AND conversation_id=$2 ORDER BY created_at DESC LIMIT 12',[userId,conversation.id])).reverse();
  const speaker=nextGroupTurn(participants,history);
  if(!speaker)continue;
  const source=[...history].reverse().find(m=>!m.sender_contact_id);
  const reply=await replyInGroup(userId,{conversation,participants,history:history.map(({sender_contact_id,sender_name,body})=>({sender_contact_id,sender_name,body})),speaker,sourceMessageId:source.id});
  if(reply)delivered++;
  // Every provider is resting: stop here; the turn is tried again on a later pass.
  else if(backgroundWaitingForCapacity())break;
 }
 return delivered;
}

export async function communicationSnapshot(userId){
 const conversations=await sql(`SELECT w.*,t.summary AS matter_summary,
  coalesce((SELECT json_agg(json_build_object('id',c.id,'name',c.name,'title',c.title) ORDER BY c.name)
    FROM world_conversation_participants p JOIN contacts c ON c.id=p.contact_id AND c.user_id=p.user_id
    WHERE p.conversation_id=w.id AND p.user_id=w.user_id),'[]'::json) participants,
  (SELECT body FROM world_conversation_messages m WHERE m.conversation_id=w.id AND m.user_id=w.user_id ORDER BY created_at DESC LIMIT 1) last_message
  FROM world_conversations w JOIN threads t ON t.id=w.thread_id AND t.user_id=w.user_id
  WHERE w.user_id=$1 ORDER BY w.last_message_at DESC NULLS LAST,w.created_at DESC LIMIT 50`,[userId]);
 const worldConversationMessages=await sql('SELECT * FROM world_conversation_messages WHERE user_id=$1 ORDER BY created_at DESC LIMIT 500',[userId]);
 return {worldConversations:conversations,worldConversationMessages,colleagueCalls:await colleagueCallSnapshot(userId)};
}

// The size of a group chat lives with the pure rules so the phone's picker shares it.
export {GROUP_MIN, GROUP_MAX};

/**
 * Starts a group chat with several of his people, like a new group on any phone, and
 * sends his first message; the group then answers in turn (sendWorldMessage).
 */
export async function startGroupConversation(user, {title, participantIds, body}) {
  const ids = [...new Set((Array.isArray(participantIds) ? participantIds : []).map(String))];
  if (ids.length < GROUP_MIN || ids.length > GROUP_MAX) throw Object.assign(new Error(`Choose ${GROUP_MIN} to ${GROUP_MAX} people for a group.`), {status: 400, expose: true});
  const text = String(body || '').trim();
  if (!text) throw Object.assign(new Error('Write the first message.'), {status: 400, expose: true});
  const conversationId = await transaction(async q => {
    const [w] = await q('SELECT id FROM worlds WHERE user_id=$1', [user.id]);
    if (!w) throw new Error('Empire unavailable');
    const people = await q('SELECT id,name FROM contacts WHERE user_id=$1 AND world_id=$2 AND id=ANY($3::uuid[])', [user.id, w.id, ids]);
    if (people.length !== ids.length) throw Object.assign(new Error('One or more people are unavailable.'), {status: 400, expose: true});
    const name = String(title || '').trim().slice(0, 140) || people.map(p => p.name.split(' ')[0]).join(', ');
    const threadId = uid(), id = uid();
    // His own matter, not one the characters manage among themselves.
    await q("INSERT INTO threads(id,user_id,world_id,contact_id,title,category,summary,status,priority) VALUES($1,$2,$3,$4,$5,'business',$6,'open','normal')",
      [threadId, user.id, w.id, people[0].id, name, text.slice(0, 500)]);
    await q('INSERT INTO world_conversations(id,user_id,world_id,thread_id,title,last_message_at) VALUES($1,$2,$3,$4,$5,now())', [id, user.id, w.id, threadId, name]);
    for (const p of people) await q('INSERT INTO world_conversation_participants(user_id,conversation_id,contact_id) VALUES($1,$2,$3)', [user.id, id, p.id]);
    return id;
  });
  const result = await sendWorldMessage(user, conversationId, text);
  return {conversationId, ...result};
}
