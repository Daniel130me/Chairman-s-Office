// Keeps character-authored text sounding like a real person in the Chairman's
// world: no assistant clichés, no Markdown, no references to the app, the
// simulation or AI, and no self-addressed messages.
//
// Two layers, deliberately:
//  1. HUMAN_VOICE_RULES steer the model when text is generated.
//  2. humanizeCharacterText() is a conservative safety net applied before the
//     text is saved. It only removes well-known machine tells; it never invents
//     words, so meaning and honesty statements are preserved.
import {toPlainText} from './plain-text.mjs';

export const HUMAN_VOICE_RULES=[
  'Write exactly like a real person in this role would text or speak to their boss or a business contact. Nobody reading it should be able to tell it was not written by a person.',
  'Plain text only: no Markdown, no asterisks or bold, no headings, no bullet symbols, no emojis unless the person clearly would.',
  'Sound natural: use contractions, vary sentence length, get to the point. Short replies are fine when the message is short. Match the Chairman’s tone; if he writes casually, reply casually.',
  'Avoid assistant clichés: never open with "Certainly", "Absolutely", "Understood", "Of course" or "Great question"; never close with "let me know if there is anything else", "please don’t hesitate" or "happy to help". Do not put "Chairman" in every message; use it rarely, the way a colleague would.',
  'Never sign your own name in a chat, never introduce yourself to someone who already knows you, never refer to yourself in the third person, and never greet yourself.',
  'Stay inside the world: never mention being an AI, a model, a simulation, a game, prompts, systems, apps, screens, notifications or "the Chairman’s Office" product. Say "I’ll call you", not "an incoming call will appear".',
  'Stay honest: if something is not done or not confirmed, say so plainly in your own words.'
].join(' ');

const NAME_PART=s=>String(s||'').replace(/[^\p{L}\p{M}' -]/gu,'').trim();
const escapeRe=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');

// Names a speaker could use for themselves: full name, first name, surname.
function selfNames(speakerName){
  const full=NAME_PART(speakerName).replace(/^(dr|mr|mrs|ms|prof)\.?\s+/i,'');
  const parts=full.split(/\s+/).filter(p=>p.length>1);
  return [...new Set([full,parts[0],parts.at(-1)].filter(Boolean))];
}

// True when a message greets its own author, e.g. Priya writing "Hi Priya, ...".
export function addressesSelf(text,speakerName){
  const names=selfNames(speakerName);
  if(!names.length)return false;
  const greeting=/^\s*(?:hi|hello|hey|dear|good\s+(?:morning|afternoon|evening))\b[\s,]*(?:(?:dr|mr|mrs|ms|prof)\.?\s+)?([\p{L}\p{M}' -]{2,60})/iu.exec(String(text||''));
  if(!greeting)return false;
  const addressed=greeting[1].toLowerCase();
  return names.some(n=>new RegExp('^'+escapeRe(n.toLowerCase())+'\\b','u').test(addressed));
}

const OPENER=/^\s*(?:certainly|absolutely|understood|of course|noted|great question)(?:\s*,\s*(?:mr\.?\s+)?(?:chairman|sir))?\s*[.!,:]\s+/i;
// Only generic sign-off filler; a concrete offer ("let me know if you want me to call her") is kept.
const CLOSER=/\s*(?:(?:please\s+)?(?:do\s+)?let me know if (?:there(?:'|’)s|there is) anything(?: else| specific| further)?[^.?!\n]*[.?!]|(?:please\s+)?(?:do\s+)?let me know if you (?:have any (?:other |further )?questions|need anything(?: else| further)?)[^.?!\n]*[.?!]|(?:if|should) (?:there(?:'|’)s|there is|you need) anything (?:else|specific|further)[^.?!\n]*[.?!]|please don(?:'|’)t hesitate[^.?!\n]*[.?!]|i(?:'|’)m happy to help[^.?!\n]*[.?!])\s*$/i;
// References to the product shell rather than the fictional world.
const PRODUCT_REFERENCES=[
  [/\s+(?:in|on|via|to)\s+(?:the\s+|your\s+)?Chairman(?:'|’)s Office(?:\s+(?:Phone|Messages|Calendar|Documents))?(?:\s+(?:app|line))?/gi,''],
  [/\byour\s+Chairman(?:'|’)s Office\s+(?:line|phone)\b/gi,'your phone'],
  [/\s+in\s+(?:the|your)\s+(?:Messages|Phone|Calendar|Documents)\s+app\b/gi,''],
  [/\s*(?:it|the call|your call) (?:will|should) (?:arrive|appear)(?: as an incoming call)?[^.?!\n]*[.?!]/gi,''],
  [/\b(?:an\s+)?incoming call from me (?:has been placed|will arrive)[^.?!\n]*([.?!])/gi,'I’m calling you now$1']
];

/**
 * @param {string} text  model or template output
 * @param {{speakerName?:string, channel?:string}} options
 * channel: 'chat' | 'voicemail' | 'email' | 'report'. Email keeps its sign-off.
 */
export function humanizeCharacterText(text,{speakerName='',channel='chat'}={}){
  const original=String(text??'').trim();
  if(!original)return original;
  let s=toPlainText(original);
  for(const [pattern,replacement] of PRODUCT_REFERENCES)s=s.replace(pattern,replacement);
  const names=selfNames(speakerName).map(escapeRe);
  // Voicemails and emails may naturally identify the sender ("Hi, it's Julian").
  if(names.length&&!['email','voicemail'].includes(channel)){
    // "Amara Okafor reporting back to the Chairman." / "Amara here." as an opening line.
    s=s.replace(new RegExp('^\\s*(?:'+names.join('|')+')\\s+(?:here|reporting(?: back)?(?: to [^.\\n]*)?)\\s*[.:!]?\\s*','iu'),'');
    // Trailing chat signatures such as "— Amara Okafor" or "- Julian".
    s=s.replace(new RegExp('\\n?\\s*[—–-]+\\s*(?:'+names.join('|')+')\\s*$','iu'),'');
  }
  // Only strip a cliché opener when real content follows it.
  const withoutOpener=s.replace(OPENER,'');
  if(withoutOpener.trim().length>=6)s=withoutOpener.charAt(0).toUpperCase()+withoutOpener.slice(1);
  const withoutCloser=s.replace(CLOSER,'');
  if(withoutCloser.trim().length>=6)s=withoutCloser;
  s=s.replace(/[ \t]{2,}/g,' ').replace(/\s+([.,;:!?])/g,'$1').replace(/\n{3,}/g,'\n\n').trim();
  return s||original;
}

const firstName=name=>NAME_PART(name).replace(/^(dr|mr|mrs|ms|prof)\.?\s+/i,'').split(/\s+/)[0]||'them';
// Lowercases the first letter to continue a sentence, but never the word "I" (or I'll, I've…).
const lowerFirst=s=>!s||/^I(\b|['’])/.test(s)?s:s.charAt(0).toLowerCase()+s.slice(1);

/**
 * The note an executive sends the Chairman after phoning a colleague.
 * Facts come only from recorded outcomes; wording is how a colleague would text it.
 * @param {{recipientName:string,outcome:'completed'|'declined'|'missed'|string,
 *   recipientLastWords?:string, followupLeft?:boolean,
 *   meeting?:{requested:boolean, confirmedAt?:string|null, issue?:string|null}}} input
 */
export function colleagueCallReportText({recipientName,outcome,recipientLastWords='',followupLeft=false,meeting={requested:false}}){
  const who=firstName(recipientName);
  const lines=[];
  if(outcome==='completed'){
    lines.push('Just spoke to '+who+'.');
    const quote=toPlainText(recipientLastWords).replace(/\s+/g,' ').trim();
    if(quote)lines.push(who+' said: “'+(quote.length>400?quote.slice(0,397).trimEnd()+'…':quote)+'”');
  }else if(outcome==='declined')lines.push(who+' declined my call.');
  else if(outcome==='missed')lines.push('I tried '+who+' but there was no answer.');
  else lines.push('I couldn’t get through to '+who+'.');
  if(followupLeft)lines.push('I’ve left a message.');
  if(meeting?.requested){
    if(meeting.confirmedAt)lines.push('We’ve agreed '+meeting.confirmedAt+'. It’s in your calendar.');
    else lines.push('Nothing is in your calendar yet'+(meeting.issue?': '+lowerFirst(toPlainText(meeting.issue)).replace(/[.]+$/,''):' because we didn’t settle on an exact time')+'.');
  }
  return lines.join(' ');
}
