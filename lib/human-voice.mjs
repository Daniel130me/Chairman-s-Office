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

/**
 * Whoever speaks or writes to the Chairman talks to him, not about him: "you can approve",
 * never "the Chairman can approve" to his face. "The Chairman" is only for talking about him
 * to someone else. Part of HUMAN_VOICE_RULES, and used on its own where he is in the room.
 */
export const ADDRESS_CHAIRMAN_RULE='When you are speaking or writing to the Chairman himself, address him directly as "you" ("you can approve it", "I need you to decide"). Never call him "the Chairman", "he" or "him" while talking to him, and never write "the Chairman will" or "so the Chairman can" in a message he is reading or a meeting he is in. Only say "the Chairman" when you are talking about him to someone else.';

/** The longest call reason the ringing screen shows under the caller's name. */
export const CALL_REASON_MAX=140;
/**
 * How a caller's reason reads on the Chairman's ringing screen: their own opening words to him,
 * not an analyst's note. Seen live: "Chairman must evaluate talent retention strategies, adjust
 * compensation frameworks…", cut off mid-word.
 */
/** Contacts of this kind work for the Chairman's group; every other kind is an outsider. */
export const STAFF_KIND='internal';

/**
 * Who a character works for, so "we" and "our" mean the right company. Seen live: Elena
 * Moretti, a friend who founded Moretti Ventures, texted about "our payment-processing
 * architecture" and "the fraud controls we run in-house", as if she were on his staff.
 * @param {{kind?:string, company?:string}} contact
 * @param {string} groupName  the Chairman's group (world name)
 */
export function affiliationRule(contact={},groupName='the Chairman’s group'){
  const company=String(contact.company||'').trim()||'your own firm';
  if(contact.kind===STAFF_KIND)return 'You work for '+groupName+' as part of the Chairman’s own team: "we" and "our" mean '+groupName+'.';
  const base='You do not work for '+groupName+' or the Chairman; you are with '+company+'. "We" and "our" mean '+company+', never his companies: say "your" about his systems, money, staff and plans. You know his internal matters only from what he or his people told you, or what is in your own records; never claim you were briefed on them otherwise. If you spoke earlier as though you worked for him or had seen his internal systems, say plainly now that you had not, rather than inventing who briefed you.';
  // Seen live: Helix's CEO, whose firm was poaching the Chairman's engineers, offered to
  // model "a retention package" for them, as if he were the Chairman's HR adviser.
  return RIVAL_KINDS.has(contact.kind)?base+' You compete with '+groupName+': you pursue '+company+'’s interests, guard your own plans, and never advise him on how to beat you.':base;
}

/** Contact kinds that compete with the Chairman's group. */
export const RIVAL_KINDS=new Set(['rival','competitor']);

export const CALL_REASON_RULE='callReason is what the caller would say to the Chairman as the call connects, in their own first-person voice, addressing him as "you": one short plain sentence under '+CALL_REASON_MAX+' characters (for example "I want a word about your engineers before we make them an offer."). Never a summary, never "Chairman must…", no jargon.';

export const HUMAN_VOICE_RULES=[
  'Write exactly like a real person in this role would text or speak to their boss or a business contact. Nobody reading it should be able to tell it was not written by a person.',
  'Plain text only: no Markdown, no asterisks or bold, no headings, no bullet symbols, no emojis unless the person clearly would.',
  'Sound natural: use contractions, vary sentence length, get to the point. Short replies are fine when the message is short. Match the Chairman’s tone; if he writes casually, reply casually.',
  'Avoid assistant clichés: never open with "Certainly", "Absolutely", "Understood", "Of course" or "Great question"; never close with "let me know if there is anything else", "please don’t hesitate" or "happy to help". Do not put "Chairman" in every message; use it rarely, the way a colleague would.',
  'Never sign your own name in a chat, never introduce yourself to someone who already knows you, never refer to yourself in the third person, and never greet yourself.',
  ADDRESS_CHAIRMAN_RULE,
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

// The words right after an opening greeting ("Hi Adewale, ..." gives "adewale, ..."), lowercased, or ''.
function greeted(text){
  const greeting=/^\s*(?:hi|hello|hey|dear|good\s+(?:morning|afternoon|evening))\b[\s,]*(?:(?:dr|mr|mrs|ms|prof)\.?\s+)?([\p{L}\p{M}' -]{2,60})/iu.exec(String(text||''));
  return greeting?greeting[1].toLowerCase():'';
}
const greets=(addressed,name)=>selfNames(name).some(n=>new RegExp('^'+escapeRe(n.toLowerCase())+'\\b','u').test(addressed));

// True when a message greets its own author, e.g. Priya writing "Hi Priya, ...".
export function addressesSelf(text,speakerName){
  const addressed=greeted(text);
  return Boolean(addressed)&&greets(addressed,speakerName);
}

/**
 * The person a message opens by greeting, when it is one of `people` and not the
 * intended reader: "Hi Adewale, ..." sent to the Chairman was written for Adewale.
 * Returns that person, or null.
 * @param {string} text
 * @param {{readerName?:string, people?:Array<{name:string}>}} options
 */
export function greetedSomeoneElse(text,{readerName='',people=[]}={}){
  const addressed=greeted(text);
  if(!addressed||(readerName&&greets(addressed,readerName)))return null;
  return people.find(p=>p?.name&&greets(addressed,p.name))||null;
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

// Words that would tell the Chairman his world is not real. Characters sometimes echo
// them from their instructions ("a nonbinding, simulated engagement"); a real colleague
// would say "draft". Applied to every character's words.
const IMMERSION_FIXES=[
  [/\b(non-?binding),?\s+(?:simulated|fictional|fictitious)\b/gi,'$1'],
  // "The simulated nature eliminates…" would read "The nature…" once the word goes.
  [/\b(?:simulated|fictional|fictitious)\s+nature\b/gi,'draft status'],
  [/\b(?:simulated|fictional|fictitious)\s+(?=[\p{L}])/giu,''],
  [/\ba\s+simulation\b/gi,'a draft'],
  [/\bsimulations\b/gi,'drafts'],
  [/\bsimulation\b/gi,'draft']
];
// A web address in a character's words is always made up: nothing on his phone can open it.
const MADE_UP_LINK=/\s*\(?\b(?:https?:\/\/|www\.)[^\s)]+\)?/gi;
// A reply that opens by reciting today's date ("Today is Thursday 31 December 2026.").
const DATE_RECITAL=/^\s*(?:today is|it(?:'|’)s|it is)\s+(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b[^.!?\n]{0,40}\d{4}\s*[.!]\s*/i;

/**
 * Keeps any character-written text in the world: no "simulated" or "fictional", and
 * no made-up web links. Leaves layout alone, so reports keep their structure.
 */
export function keepInWorld(text){
  let s=String(text??'');
  for(const [pattern,replacement] of IMMERSION_FIXES)s=s.replace(pattern,replacement);
  return s.replace(MADE_UP_LINK,'').replace(/[ \t]{2,}/g,' ');
}

/**
 * The same clean-up for words a character wrote before these rules existed and that are
 * still stored (seen live: a "nonbinding, simulated engagement" mail from November, a
 * made-up meeting link, "Today is Thursday 31 December 2026."). Applied when the phone
 * is sent its state, so old messages read like new ones; nothing stored is changed.
 */
// A phone capitalises "i" as you type it, and the first word of each sentence. Seen live:
// a safety regulator's text read "Good evening, chairman. i wanted to quickly touch base…
// let me know… thanks." The pronoun is always fixed; sentence starts are fixed only when
// the text shows that lowercase typing, so "U.S. dollars" and the like are left alone.
const LOWER_I=/(^|[\s“"(])i(?=$|[\s,.;:!?’'”)])|(^|[\s“"(])i(?=['’](?:m|ve|ll|d)\b)/g;
// After a word of two or more small letters, so abbreviations such as "U.S." or "e.g." never count.
const LOWER_SENTENCE_START=/([a-z0-9]{2}[.!?]\s+)([a-z])/g;
/** The text as a phone's keyboard would have left it: "i" and sentence starts capitalised. Pure. */
export function phoneCapitalisation(text){
  if(typeof text!=='string'||!text)return text;
  const lowercaseTyping=new RegExp(LOWER_I.source).test(text);
  let s=text.replace(LOWER_I,(match,a,b)=>(a??b??'')+'I');
  if(lowercaseTyping)s=s.replace(LOWER_SENTENCE_START,(m,gap,letter)=>gap+letter.toUpperCase());
  return s;
}

export function cleanStoredCharacterText(text){
  if(typeof text!=='string'||!text)return text;
  const s=phoneCapitalisation(keepInWorld(text));
  const withoutDate=s.replace(DATE_RECITAL,'');
  return withoutDate.trim().length>=6?withoutDate.charAt(0).toUpperCase()+withoutDate.slice(1):s;
}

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
  s=phoneCapitalisation(keepInWorld(s));
  const withoutDate=s.replace(DATE_RECITAL,'');
  if(withoutDate.trim().length>=6)s=withoutDate.charAt(0).toUpperCase()+withoutDate.slice(1);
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
    const clipped=quote.length>400?quote.slice(0,397).trimEnd()+'…':quote;
    // A recap that already names them ("Farah sent three slots…") is passed on as it is;
    // "Farah said: “Farah sent…”" reads as her talking about herself (seen live).
    if(quote)lines.push(new RegExp('^'+escapeRe(who)+'\\b','iu').test(clipped)?clipped:who+' said: “'+clipped+'”');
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

/**
 * Asking which meeting he means, by name, the way a Chief of Staff would. Seen live: "I have
 * more than one meeting proposal awaiting your direction. Which person should I contact?"
 * @param {string[]} names  full names of the people waiting on a time from him
 */
export function waitingOnYouReply(names=[]){
  const firsts=[...new Set(names.filter(Boolean).map(n=>String(n).trim().replace(/^(dr|mr|mrs|ms|prof)\.?\s+/i,'').split(/\s+/)[0]))];
  if(firsts.length<2)return 'A few meetings are waiting on a time from you. Who do you mean?';
  if(firsts.length===2)return firsts.join(' and ')+' are both waiting on a time from you. Which one do you mean?';
  return firsts.slice(0,-1).join(', ')+' and '+firsts.at(-1)+' are all waiting on a time from you. Which one do you mean?';
}

// Texts that only close an exchange. Real people usually leave "thanks" or "ok" unanswered;
// an AI reply to it ("Okay." back to "Okay") reads as a machine that must always answer.
const CLOSING_TEXTS=new Set(['ok','okay','k','kk','alright','all right','got it','noted','thanks','thank you','thanks a lot','thank you so much','many thanks','thx','cheers','great','great thanks','perfect','perfect thanks','cool','fine','sounds good','will do','ok thanks','okay thanks','ok thank you','okay thank you','noted thanks','got it thanks']);
/** Longest text (characters, before cleaning) that can be a bare closing. */
const MAX_CLOSING_LENGTH=40;
// A last message that asks, offers or proposes turns "ok" into an answer or a go-ahead.
const OPEN_ASK=/\?|\b(shall i|should i|want me to|would you like|do you want|let me know|if you(?:'|’)d like|can i|may i|i can|i could)\b/i;

/**
 * True when the Chairman's text only closes the exchange and the other person would
 * leave it unanswered: a bare "ok" or "thanks", after a message of theirs that asked
 * nothing and offered nothing. Pure. lastIncoming is their latest text, or null.
 * Emails and replies to missed calls are never closings (the caller decides that).
 */
export function isClosingText(body,lastIncoming){
 const raw=String(body||'').trim();
 if(!raw||raw.length>MAX_CLOSING_LENGTH)return false;
 const words=raw.toLowerCase().replace(/[^\p{L}\s']/gu,' ').replace(/\s+/g,' ').trim();
 if(!CLOSING_TEXTS.has(words))return false;
 // Nothing of theirs to close: "ok" out of the blue still deserves a "what's up?".
 if(!lastIncoming)return false;
 return !OPEN_ASK.test(String(lastIncoming));
}
