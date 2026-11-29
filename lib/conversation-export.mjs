// Exports every stored conversation for one user as JSON Lines (one conversation
// per line), for test replays and training datasets. Read-only and user-scoped.
//
// Record shape (all types):
//   {type, id, started_at, ended_at, status, participants:[{name,title,side}],
//    summary, failure, vapi_call_id, turns:[{speaker,role,text,at,channel}]}
// type: 'voice-call' | 'message-thread' | 'colleague-call' | 'meeting'
import {sql} from '../backend/src/db.mjs';

// Upper bounds keep one export request well within serverless memory limits.
const MAX_CALLS=2000,MAX_MESSAGES=20000,MAX_COLLEAGUE_CALLS=2000,MAX_TURNS=40000,MAX_MEETINGS=500;

const iso=v=>v?new Date(v).toISOString():null;
const person=(name,title,side)=>({name:name||'Unknown',title:title||null,side});

export async function conversationRecords(userId){
  const [calls,messages,colleagueCalls,colleagueTurns,meetings,meetingTurns,chairman]=await Promise.all([
    sql(`SELECT c.id,c.started_at,c.ended_at,c.status,c.transcript,c.summary,c.failure_type,c.failure_stage,c.failure_detail,c.vapi_call_id,k.name,k.title
      FROM calls c LEFT JOIN contacts k ON k.id=c.contact_id AND k.user_id=c.user_id WHERE c.user_id=$1 ORDER BY c.started_at LIMIT ${MAX_CALLS}`,[userId]),
    sql(`SELECT m.contact_id,m.direction,m.channel,m.subject,m.body,m.created_at,k.name,k.title
      FROM messages m JOIN contacts k ON k.id=m.contact_id AND k.user_id=m.user_id WHERE m.user_id=$1 ORDER BY m.contact_id,m.created_at LIMIT ${MAX_MESSAGES}`,[userId]),
    sql(`SELECT cc.id,cc.started_at,cc.ended_at,cc.status,cc.reason,a.name caller_name,a.title caller_title,b.name recipient_name,b.title recipient_title
      FROM colleague_calls cc JOIN contacts a ON a.id=cc.caller_id AND a.user_id=cc.user_id JOIN contacts b ON b.id=cc.recipient_id AND b.user_id=cc.user_id
      WHERE cc.user_id=$1 ORDER BY cc.started_at NULLS LAST LIMIT ${MAX_COLLEAGUE_CALLS}`,[userId]),
    sql(`SELECT source_colleague_call_id,sender_name,body,created_at,call_turn_index FROM world_conversation_messages
      WHERE user_id=$1 AND source_colleague_call_id IS NOT NULL ORDER BY source_colleague_call_id,call_turn_index,created_at LIMIT ${MAX_TURNS}`,[userId]),
    sql(`SELECT id,title,start_at,status FROM meetings WHERE user_id=$1 ORDER BY start_at LIMIT ${MAX_MEETINGS}`,[userId]),
    sql(`SELECT t.meeting_id,t.speaker,t.message,t.created_at,k.name,k.title FROM meeting_turns t LEFT JOIN contacts k ON k.id=t.contact_id AND k.user_id=t.user_id
      WHERE t.user_id=$1 ORDER BY t.meeting_id,t.created_at LIMIT ${MAX_TURNS}`,[userId]),
    sql('SELECT name FROM users WHERE id=$1',[userId])
  ]);
  const chairmanName=chairman[0]?.name||'Chairman';
  const records=[];

  for(const c of calls){
    const turns=(Array.isArray(c.transcript)?c.transcript:[]).map(t=>({speaker:t.role==='user'?chairmanName:c.name,role:t.role==='user'?'chairman':'character',text:t.text,at:t.at||null,channel:'voice'}));
    records.push({type:'voice-call',id:c.id,started_at:iso(c.started_at),ended_at:iso(c.ended_at),status:c.status,
      participants:[person(chairmanName,'Chairman','chairman'),person(c.name,c.title,'character')],summary:c.summary||null,
      failure:c.status==='failed'?{type:c.failure_type,stage:c.failure_stage,detail:c.failure_detail}:null,vapi_call_id:c.vapi_call_id||null,turns});
  }

  // Messages form one thread per contact, across chat, email and voicemail.
  const threads=new Map();
  for(const m of messages){
    if(!threads.has(m.contact_id))threads.set(m.contact_id,{name:m.name,title:m.title,turns:[]});
    threads.get(m.contact_id).turns.push({speaker:m.direction==='outgoing'?chairmanName:m.name,role:m.direction==='outgoing'?'chairman':'character',
      text:m.subject?m.subject+'\n\n'+m.body:m.body,at:iso(m.created_at),channel:m.channel});
  }
  for(const [contactId,t] of threads){
    records.push({type:'message-thread',id:contactId,started_at:t.turns[0]?.at||null,ended_at:t.turns.at(-1)?.at||null,status:'open',
      participants:[person(chairmanName,'Chairman','chairman'),person(t.name,t.title,'character')],summary:null,failure:null,vapi_call_id:null,turns:t.turns});
  }

  const turnsByCall=Map.groupBy?Map.groupBy(colleagueTurns,t=>t.source_colleague_call_id):groupBy(colleagueTurns,t=>t.source_colleague_call_id);
  for(const cc of colleagueCalls){
    records.push({type:'colleague-call',id:cc.id,started_at:iso(cc.started_at),ended_at:iso(cc.ended_at),status:cc.status,
      participants:[person(cc.caller_name,cc.caller_title,'caller'),person(cc.recipient_name,cc.recipient_title,'recipient')],summary:cc.reason||null,failure:null,vapi_call_id:null,
      turns:(turnsByCall.get(cc.id)||[]).map(t=>({speaker:t.sender_name,role:t.sender_name===cc.caller_name?'caller':'recipient',text:t.body,at:iso(t.created_at),channel:'voice'}))});
  }

  const turnsByMeeting=Map.groupBy?Map.groupBy(meetingTurns,t=>t.meeting_id):groupBy(meetingTurns,t=>t.meeting_id);
  for(const m of meetings){
    const turns=(turnsByMeeting.get(m.id)||[]).map(t=>({speaker:t.name||(t.speaker==='chairman'?chairmanName:t.speaker),role:t.speaker==='chairman'?'chairman':'character',text:t.message,at:iso(t.created_at),channel:'meeting'}));
    records.push({type:'meeting',id:m.id,started_at:iso(m.start_at),ended_at:turns.at(-1)?.at||null,status:m.status,
      participants:[...new Map(turns.map(t=>[t.speaker,person(t.speaker,null,t.role)])).values()],summary:m.title,failure:null,vapi_call_id:null,turns});
  }

  return records.sort((a,b)=>String(a.started_at||'').localeCompare(String(b.started_at||'')));
}

// Fallback for runtimes without Map.groupBy (Node < 21).
function groupBy(items,key){const map=new Map();for(const item of items){const k=key(item);if(!map.has(k))map.set(k,[]);map.get(k).push(item);}return map;}

export const toJsonLines=records=>records.map(r=>JSON.stringify(r)).join('\n')+(records.length?'\n':'');
