
export const dayLabel=d=>new Date(d).toLocaleDateString(undefined,{weekday:'long',month:'long',day:'numeric'});
export const initials=s=>(s||'??').split(/\s+/).slice(0,2).map(x=>x[0]).join('').toUpperCase();

/**
 * People are never shown as numbers on the phone. These turn a stored 0-100 score
 * into the word a chief of staff would use. Bands are inclusive lower bounds,
 * highest first.
 */
export const STANDING_WORDS=Object.freeze([      // how someone stands with the Chairman
  {min:80,word:'Very strong'},
  {min:65,word:'Strong'},
  {min:45,word:'Steady'},
  {min:30,word:'Cooling'},
  {min:0,word:'Strained'}
]);
export const LEVEL_WORDS=Object.freeze([         // a personal trait such as ambition
  {min:80,word:'Very high'},
  {min:60,word:'High'},
  {min:40,word:'Moderate'},
  {min:20,word:'Low'},
  {min:0,word:'Very low'}
]);
export function scoreWord(score,bands=STANDING_WORDS){
  const value=Number(score);
  if(score===null||score===undefined||score===''||!Number.isFinite(value))return 'Not yet clear';
  return (bands.find(band=>value>=band.min)||bands[bands.length-1]).word;
}

/**
 * Colour tone for a record's status word, for the .status-pill tone classes.
 * Statuses vary by app; anything not listed stays neutral.
 */
const STATUS_TONES=Object.freeze({
  positive:['approved','executed','completed','active','paid','settled','accepted','confirmed','closed-won','delivered','resolved'],
  negative:['rejected','failed','declined','cancelled','canceled','terminated','disputed','overdue','defaulted','breached','lost'],
  warning:['pending','ready','review','under-review','queued','proposed','draft','suspended','investigating','at-risk']
});
export function statusTone(status){
  const key=String(status||'').toLowerCase();
  return Object.keys(STATUS_TONES).find(tone=>STATUS_TONES[tone].includes(key))||'';
}

/** Words that describe a company's legal form rather than its identity. */
const COMPANY_FORM_WORDS=new Set(['group','limited','ltd','plc','inc','llc','holdings','company','co','&','and','of','the']);
/**
 * Two-letter mark for a company's logo tile. Subsidiaries usually share the
 * group's name ("Node 71 Banking & Finance Group"), so the shared prefix is
 * dropped first; otherwise every tile would read "N7".
 */
export function companyMark(name,groupName=''){
  const words=String(name||'').split(/\s+/).filter(Boolean);
  const prefix=String(groupName||'').split(/\s+/).filter(Boolean);
  let start=0;
  while(start<prefix.length&&start<words.length-1&&words[start].toLowerCase()===prefix[start].toLowerCase())start++;
  const distinctive=words.slice(start).filter(w=>!COMPANY_FORM_WORDS.has(w.toLowerCase()));
  const source=distinctive.length?distinctive:words;
  return initials(source.join(' '))||'··';
}

/** Up to this many decimals are shown for a stock quantity (stored as numeric(…,4)). */
const QUANTITY_DECIMALS=4;
/** A stock quantity as people write it: "0.0000" → "0", "12.5000" → "12.5". */
export function quantity(value){
  const n=Number(value);
  return Number.isFinite(n)?n.toLocaleString(undefined,{maximumFractionDigits:QUANTITY_DECIMALS}):String(value??'');
}
