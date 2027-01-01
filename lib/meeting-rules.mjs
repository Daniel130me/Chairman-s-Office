// The latest of the meeting discussion each speaker reads: enough for a full round of nine.
export const MEETING_DISCUSSION_CHARS=4000;
/**
 * What a speaker is told about colleagues who already answered this same question, so the
 * second and third voices bring their own angle instead of restating the first (seen live:
 * the Chief of Staff repeated the CFO's figures and conclusion almost word for word).
 * @param {Array<{speaker:string}>} earlier  replies already given in this round, in order
 */
export function earlierThisRoundRule(earlier){
 const names=[...new Set((earlier||[]).map(x=>x&&x.speaker).filter(Boolean))];
 if(!names.length)return '';
 return names.join(' and ')+' already answered this. Do not restate their figures, reasons or next step. Speak from your own role and add something they did not cover: a different risk, consequence, condition or option. If you simply agree, say so in a few words and move straight to what you add.';
}

export function buildMeetingPrompt({meetingTitle,empireName,person,attendees,history,followUp=false,allowInterjection=false,earlierThisRound=[]}){
 const people=(attendees||[]).filter(x=>x.id!==person.id).map(x=>x.name+' ('+x.title+')').join('; ');
 const discussion=(history||[]).map(x=>x.speaker+': '+x.message).join(' | ').slice(-MEETING_DISCUSSION_CHARS);
 return 'Meeting: '+meetingTitle+'. Empire: '+empireName+'. You are '+person.name+', '+person.title+'. Your professional temperament: '+person.temperament+'. Your agenda: '+person.agenda+'. Other participants: '+people+'. Discussion so far: '+discussion+'. '+(followUp?'This is an executive-led follow-up debate. No new Chairman statement was made. Address a specific earlier executive argument, refine or challenge it, or identify a genuine remaining question. ':'')+(earlierThisRound.length?earlierThisRoundRule(earlierThisRound)+' ':'')+'The Chairman is in the room and hears every word: whenever your point is for him, say you, not the Chairman. Respond directly to the latest point, including another executive’s argument when relevant. State your independent view, explain your reasoning, respectfully disagree where appropriate, cite only facts present in the discussion or your authorised business context, and offer one practical next step, all within '+MAX_SPOKEN_SENTENCES+' short sentences at most; stop there. Do not repeat another participant without adding analysis. Do not claim actions or votes that have not occurred. Speak in first person without a role prefix.'+(allowInterjection?' If a genuinely brief challenge or acknowledgement would naturally take the floor as the preceding executive finishes, you may begin with the exact marker [INTERJECT] followed by one short sentence (at most 100 characters). Otherwise give your normal response. Never add the marker merely to create drama.':'');
}

/** A spoken boardroom reply keeps to this many sentences, as people do around a table. */
export const MAX_SPOKEN_SENTENCES=3;
// Titles and short forms whose full stop does not end a sentence ("Dr. Kovács", "e.g. payroll").
const NOT_SENTENCE_ENDS=new Set(['mr','mrs','ms','dr','prof','st','jr','sr','vs','etc','inc','ltd','co','corp','no','e.g','i.e','approx','est','dept','jan','feb','mar','apr','jun','jul','aug','sep','sept','oct','nov','dec']);

/**
 * Keeps the first `max` whole sentences of a spoken reply and drops the rest, so a reply never
 * stops mid-thought. A full stop only ends a sentence when whitespace and a capital letter, digit
 * or opening quote follow it, and it is not a known short form; decimals like 421.8 never split.
 * The original spacing, including paragraph breaks, is kept for what remains.
 */
export function keepSpokenSentences(text,max=MAX_SPOKEN_SENTENCES){
 if(typeof text!=='string')return text;
 const boundary=/([.!?]["'\u201d\u2019)]*)(\s+)(?=["'\u201c\u2018(]?[A-Z0-9\u00C0-\u024F])/g;
 let count=0,m;
 while((m=boundary.exec(text))){
  const before=text.slice(0,m.index).match(/([A-Za-z.]+)$/);
  if(m[1][0]==='.'&&before&&(NOT_SENTENCE_ENDS.has(before[1].toLowerCase())||/^[A-Z]$/.test(before[1])))continue;
  count++;
  if(count===max)return withoutTrailingSetup(text.slice(0,m.index+m[1].length).trim());
 }
 return text;
}

// A sentence that only opens the next point ("A second risk is the system availability you
// mentioned, Nadia.", "Also:"). Seen live as the last line of a trimmed group reply.
const SETUP_SENTENCE=/^(?:(?:a|the)\s+)?(?:second|third|fourth|another|next|other|final)\b|^(?:also|plus|secondly|thirdly|finally|and|then)\b|:\s*$/i;

/**
 * After a trim, a reply must end on a whole thought, so a last sentence that only sets up
 * what was cut is dropped too, while at least one sentence remains. Only used on trimmed text:
 * a reply that ends naturally keeps every word.
 */
function withoutTrailingSetup(text){
 const boundary=/[.!?]["'\u201d\u2019)]*\s+(?=["'\u201c\u2018(]?[A-Z0-9\u00C0-\u024F])/g;
 let lastStart=0,m;
 while((m=boundary.exec(text)))lastStart=m.index+m[0].length;
 if(lastStart===0)return text;
 return SETUP_SENTENCE.test(text.slice(lastStart).trim())?text.slice(0,lastStart).trim():text;
}

export function parseMeetingReply(raw,{allowInterjection=false}={}){if(typeof raw!=='string'||!raw.trim())return null;const trimmed=raw.trim(),marked=/^\[INTERJECT\]\s*/i.test(trimmed),message=keepSpokenSentences(trimmed.replace(/^\[INTERJECT\]\s*/i,'').trim()).slice(0,1800);if(!message)return null;return {message,deliveryStyle:marked&&allowInterjection&&message.length<=100&&!message.includes('\n')?'interjection':'normal'};}
