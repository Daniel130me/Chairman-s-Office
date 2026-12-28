// Turns database evidence rows into the plain-language lines a person would put
// in an internal report, instead of raw JSON. Pure: no I/O, no invented data.

const DATE_KEY=/(_at|_on|date)$/;
const MONEY_KEY=/(value|amount|salary|cash|revenue|valuation|assumption|total|cost|price)$/;
const SKIP_KEY=/^(id|user_id|world_id|company_id|case_id|contact_id)$/;

const label=key=>key.replace(/_/g,' ').replace(/^./,c=>c.toUpperCase());

function readableDate(value){
  const d=new Date(value);
  if(Number.isNaN(d.getTime()))return String(value);
  return d.toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});
}

function readableValue(key,value){
  if(value===null||value===undefined||value==='')return null;
  if(DATE_KEY.test(key))return readableDate(value);
  if(MONEY_KEY.test(key)&&Number.isFinite(Number(value)))return 'USD '+Number(value).toLocaleString('en-US',{maximumFractionDigits:2});
  if(typeof value==='object')return Object.entries(value).map(([k,v])=>label(k)+' '+v).join(', ').slice(0,300);
  return String(value).replace(/\s+/g,' ').trim().slice(0,400);
}

/**
 * @param {object[]} rows   evidence records
 * @param {string} emptyText what to say when there are none
 * @returns {string} numbered plain-text lines, e.g. "1. Supply deal. Counterparty: Acme; value: USD 1,200"
 */
export function formatRecords(rows,emptyText='None on record.'){
  if(!Array.isArray(rows)||!rows.length)return emptyText;
  return rows.map((row,i)=>{
    const entries=Object.entries(row||{}).filter(([k])=>!SKIP_KEY.test(k));
    const [firstKey,firstValue]=entries[0]||['',''];
    const rest=entries.slice(1).map(([k,v])=>{const r=readableValue(k,v);return r===null?null:label(k).toLowerCase()+': '+r;}).filter(Boolean);
    const head=readableValue(firstKey,firstValue)||'Record';
    return (i+1)+'. '+head+(rest.length?'. '+rest.join('; ').replace(/^./,c=>c.toUpperCase()):'');
  }).join('\n');
}

/** A money amount the way a finance person writes it: USD 25,555.55. */
export function money(value){
  const n=Number(value);
  return Number.isFinite(n)?'USD '+n.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2}):String(value);
}

export function reportHeader({preparedBy,role,instructions,now=new Date()}){
  return 'Prepared by '+preparedBy+', '+role+', on '+readableDate(now)+'.\n\nWhat you asked for: '+String(instructions||'').trim()+'\n\nThis is based on our own records as they stand today.';
}
