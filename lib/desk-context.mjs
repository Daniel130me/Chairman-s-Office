// Grounding context for character conversations.
//
// Why: characters repeated a deal that never existed (an invented "North Star
// Freight acquisition") because their own earlier call recaps were fed back as
// if they were records, and the Chief of Staff could not see who the Chairman
// had actually been talking to. This module supplies real records only:
//  - a directory of who is who (every character may know names and roles);
//  - for the Chief of Staff, whose job is the Chairman's diary and inbox, a
//    short view of his actual desk: recent correspondence, open matters and
//    upcoming meetings. Other characters never receive another person's messages.
import {CHAIRMAN_MATTERS} from './chairman-matters.mjs';
import {sql} from '../backend/src/db.mjs';
import {toPlainText} from './plain-text.mjs';
import {localWhen} from './present-moment.mjs';

const DIRECTORY_LIMIT=60;
// Latest few messages per person, for the most recently active people, so one
// busy correspondent cannot push everyone else out of view.
const DESK_PEOPLE_LIMIT=10;
const DESK_MESSAGES_PER_PERSON=3;
const DESK_WINDOW_DAYS=7;
const SNIPPET=220;
// A text reply's lean briefing (lib/briefing-relevance.mjs): the whole team, outsiders
// only when the conversation names them, and a shorter desk. Calls keep everything.
const LEAN_DESK_OTHER_PEOPLE=4;
const LEAN_OPEN_MATTERS=5;

const snippet=text=>toPlainText(text).replace(/\s+/g,' ').trim().slice(0,SNIPPET);

export const GROUNDING_RULES=[
  'GROUND TRUTH: Only talk about deals, acquisitions, contracts, figures, people and events that appear in the records given to you here (directory, desk, company figures, tasks, memories).',
  'Your recaps of earlier calls are your own memory of what was said and can be wrong; never present something from a recap as fact unless the records confirm it, and never bring up a deal or figure that is not in the records.',
  'If the Chairman asks about something you have no record of, say plainly that you have nothing on it and offer to find out. Never guess what someone said or speculate about who a person is.',
  'Follow the Chairman’s topic. When he mentions a person, use the directory and desk to know who they are and what they have actually said; do not steer back to your own agenda.'
].join(' ');

/**
 * Whether a conversation names a person: their full name, a distinctive part of it
 * (three letters or more), or their organisation. Case-insensitive, whole words.
 */
export function mentions(text,person){
  const lower=String(text||'').toLowerCase();
  if(!lower)return false;
  const words=[person.name,...String(person.name||'').split(/\s+/),person.company].filter(w=>w&&w.replace(/[^a-z]/gi,'').length>=3);
  return words.some(w=>new RegExp('\\b'+w.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'\\b').test(lower));
}

/** Lean directory: the whole team, plus outsiders the conversation names. Pure. */
export function leanPeople(people,focusText){
  return people.filter(p=>p.kind==='internal'||mentions(focusText,p));
}

/** Shared, non-private knowledge: names, roles and organisations. */
export async function directoryLines(userId,worldId,selfId,{lean=false,focusText=''}={}){
  const all=await sql(`SELECT name,title,company,kind FROM contacts
    WHERE user_id=$1 AND world_id=$2 AND id<>$3 ORDER BY (kind='internal') DESC,created_at DESC LIMIT ${DIRECTORY_LIMIT}`,[userId,worldId,selfId]);
  const people=lean?leanPeople(all,focusText):all;
  return people.map(p=>p.name+' — '+p.title+(p.company?' at '+p.company:'')+(p.kind==='internal'?' (our team)':' (external)')).join('; ');
}

/** The Chairman's actual desk, for the Chief of Staff only. */
export async function chairmanDesk(userId,worldId,selfId,{lean=false,focusText='',timezone='UTC'}={}){
  const [messages,matters,meetings]=await Promise.all([
    sql(`WITH recent AS (
        SELECT m.contact_id,m.direction,m.channel,m.body,m.created_at,
          row_number() OVER (PARTITION BY m.contact_id ORDER BY m.created_at DESC) AS rn,
          max(m.created_at) OVER (PARTITION BY m.contact_id) AS last_at
        FROM messages m
        WHERE m.user_id=$1 AND m.world_id=$2 AND m.contact_id<>$3 AND m.created_at>now()-make_interval(days=>${DESK_WINDOW_DAYS})),
      people AS (SELECT contact_id,max(last_at) AS last_at FROM recent GROUP BY contact_id ORDER BY max(last_at) DESC LIMIT ${DESK_PEOPLE_LIMIT})
      SELECT c.name,r.direction,r.channel,r.body,r.created_at FROM recent r
      JOIN people p ON p.contact_id=r.contact_id
      JOIN contacts c ON c.id=r.contact_id AND c.user_id=$1
      WHERE r.rn<=${DESK_MESSAGES_PER_PERSON}
      ORDER BY p.last_at DESC,r.created_at`,[userId,worldId,selfId]),
    sql(`SELECT title,summary,priority FROM threads WHERE user_id=$1 AND world_id=$2 AND status='open' AND ${CHAIRMAN_MATTERS} ORDER BY CASE priority WHEN 'high' THEN 0 ELSE 1 END,updated_at DESC LIMIT 10`,[userId,worldId]),
    sql("SELECT title,start_at FROM meetings WHERE user_id=$1 AND world_id=$2 AND status<>'concluded' AND start_at>now()-interval '1 hour' ORDER BY start_at LIMIT 8",[userId,worldId])
  ]);
  const kept=lean?leanCorrespondence(messages,focusText):messages;
  // Times in the world's own timezone, the way the Chairman says them.
  const correspondence=kept.map(m=>(m.direction==='incoming'?m.name+' to the Chairman':'Chairman to '+m.name)+' ('+localWhen(m.created_at,timezone)+'): '+snippet(m.body));
  const openMatters=lean?matters.slice(0,LEAN_OPEN_MATTERS):matters;
  return {
    correspondence:correspondence.join(' | ')||'No correspondence in the last week.',
    openMatters:openMatters.map(t=>t.title+(t.summary?' — '+snippet(t.summary):'')).join(' | ')||'No open matters.',
    upcomingMeetings:meetings.map(m=>m.title+' at '+localWhen(m.start_at,timezone)).join(' | ')||'None scheduled.'
  };
}

/**
 * Lean desk correspondence: everything with people the conversation names, and only the
 * latest message from a few of the other most recent correspondents. Keeps input order
 * (most recent person first). Pure.
 */
export function leanCorrespondence(messages,focusText){
  const named=new Set(),others=new Map();
  for(const m of messages){
    if(mentions(focusText,{name:m.name}))named.add(m.name);
    else others.set(m.name,m);
  }
  const otherNames=[...others.keys()].slice(0,LEAN_DESK_OTHER_PEOPLE);
  return messages.filter(m=>named.has(m.name)||(otherNames.includes(m.name)&&others.get(m.name)===m));
}

/** Only the Chief of Staff manages the Chairman's diary and inbox. */
export function canSeeChairmanDesk(contact){
  return contact?.kind==='internal'&&contact?.title==='Chief of Staff';
}

/** Prompt section combining the directory, the desk (if authorised) and the grounding rules. */
export async function groundingContext({userId,worldId,contact,timezone='UTC',lean=false,focusText='',includeDesk=true}){
  const [directory,desk]=await Promise.all([
    directoryLines(userId,worldId,contact.id,{lean,focusText}),
    includeDesk&&canSeeChairmanDesk(contact)?chairmanDesk(userId,worldId,contact.id,{lean,focusText,timezone}):null
  ]);
  const parts=['WHO IS WHO (directory): '+(directory||'No other contacts yet.')+'.'];
  if(desk){
    parts.push('THE CHAIRMAN’S DESK (you manage his diary and correspondence; these are the real records). Recent correspondence: '+desk.correspondence+'. Open matters: '+desk.openMatters+'. Upcoming meetings: '+desk.upcomingMeetings+'.');
  }
  parts.push(GROUNDING_RULES);
  return parts.join(' ');
}
