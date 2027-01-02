const DAYS=['monday','tuesday','wednesday','thursday','friday','saturday','sunday'];
export function meetingProposalChoices(value){
 const text=String(value??'').replace(/[\u00a0\u202f]/g,' ');
 const pattern=/\b(?:next\s+week\s+)?(?:on\s+)?(monday|tuesday|wednesday|thursday|friday|saturday|sunday)\s+(?:at\s+)?(?:(\d{1,2})(?::([0-5]\d))?\s*(a\.?m\.?|p\.?m\.?)|([01]?\d|2[0-3]):([0-5]\d))\s*(CET|CEST|WAT|UTC|GMT|EST|EDT|CST|CDT|MST|MDT|PST|PDT)\b/gi;
 const choices=[],seen=new Set();
 for(const match of text.matchAll(pattern)){
  const day=match[1].toLowerCase(),suffix=match[4]?.replace(/\./g,'').toUpperCase()||'';
  const hour=Number(match[2]??match[5]),minute=Number(match[3]??match[6]??0),zone=match[7].toUpperCase();
  if(!DAYS.includes(day)||!Number.isInteger(hour)||hour<0||hour>(suffix?12:23)||((suffix)&&hour<1))continue;
  const time=suffix?String(hour)+(minute?':'+String(minute).padStart(2,'0'):'')+' '+suffix:String(hour).padStart(2,'0')+':'+String(minute).padStart(2,'0');
  const optionText=day[0].toUpperCase()+day.slice(1)+' '+time+' '+zone;
  const key=[day,hour,minute,suffix,zone].join(':');
  if(seen.has(key))continue;
  seen.add(key);
  choices.push({key,day,hour,minute,timezone:zone,optionText,label:day[0].toUpperCase()+day.slice(1)+' · '+time+' '+zone});
 }
 return choices;
}

// The days a lapsed meeting request was for, so the Calendar can show it, greyed, on those
// days, as a phone shows an invite that went by unanswered. Mirrors the server's lapse rule
// (lib/calendar-actions.mjs): "today"/"tomorrow", and weekday names with no date and no
// "next" (BEYOND_THIS_WEEK there). A request pinned to a date or the next week gets no day:
// better shown only under Past requests than on a guessed day.
const WEEKDAY_NAMES=['sunday','monday','tuesday','wednesday','thursday','friday','saturday'];
const BEYOND_THIS_WEEK=/\b(next|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b|\d{1,2}\/\d{1,2}/i;
const SAME_DAY=/\b(today|tonight|this (morning|afternoon|evening))\b/i;
const NEXT_DAY=/\btomorrow\b/i;
/** The phone's own YYYY-MM-DD for a date. */
function localKey(d){return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');}
/**
 * Day keys (YYYY-MM-DD, phone time) a request sent at sentAt was asking about, oldest
 * first; [] when the text names no day this rule can place. Pure.
 */
export function requestedDays(text,sentAt){
 const sent=new Date(sentAt);
 if(!text||Number.isNaN(sent.getTime()))return [];
 const source=String(text),offsets=new Set();
 if(SAME_DAY.test(source))offsets.add(0);
 if(NEXT_DAY.test(source))offsets.add(1);
 if(!BEYOND_THIS_WEEK.test(source)){
  WEEKDAY_NAMES.forEach((name,dow)=>{
   // 1 to 7 days on: the same weekday as the sending day means a week later.
   if(new RegExp('\\b'+name+'\\b','i').test(source))offsets.add((dow-sent.getDay()+6)%7+1);
  });
 }
 return [...offsets].sort((a,b)=>a-b).map(n=>{const d=new Date(sent);d.setDate(d.getDate()+n);return localKey(d);});
}
