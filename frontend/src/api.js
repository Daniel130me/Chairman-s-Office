export class ApiError extends Error{constructor(message,status=0){super(message);this.name='ApiError';this.status=status;}}
export async function api(route,options={}){
 const method=options.method||'GET';if(typeof navigator!=='undefined'&&navigator.onLine===false)throw new ApiError('Offline. Reconnect before sending requests.');
 let r;try{r=await fetch('/api'+route,{method,credentials:'include',cache:'no-store',signal:options.signal,headers:{'Content-Type':'application/json','X-CO-Request':'1',...options.headers},body:options.body===undefined?undefined:JSON.stringify(options.body)});}catch(e){if(e.name==='AbortError')throw e;throw new ApiError(method==='GET'?'Unable to connect to your office. Reconnect and retry.':'Connection interrupted. The outcome is unknown; check the latest records before retrying.');}
 const data=await r.json().catch(()=>null);if(!r.ok)throw new ApiError(data?.error||'Request failed ('+r.status+')',r.status);if(!data)throw new ApiError('Unexpected response from your office.',r.status);return data;
}
export const usd=n=>new Intl.NumberFormat('en-US',{notation:'compact',style:'currency',currency:'USD',maximumFractionDigits:1}).format(Number(n||0));
export const shortDate=x=>x?new Date(x).toLocaleDateString(undefined,{month:'short',day:'numeric'}):'';
export const shortTime=x=>x?new Date(x).toLocaleTimeString(undefined,{hour:'numeric',minute:'2-digit'}):'';
/**
 * The time a list row shows, as a phone's inbox does: today's time, "Yesterday",
 * the weekday within the last week, then the date (with the year once it differs).
 * Compared on local calendar days, so 11:50 PM yesterday still reads "Yesterday".
 */
export function listTime(x,now=new Date()){
 if(!x)return '';const d=new Date(x);if(Number.isNaN(d.getTime()))return '';
 const day=v=>new Date(v.getFullYear(),v.getMonth(),v.getDate()).getTime();
 const daysAgo=Math.round((day(now)-day(d))/864e5);   // DST-safe: whole local days apart
 if(daysAgo<=0)return shortTime(d);
 if(daysAgo===1)return 'Yesterday';
 if(daysAgo<7)return d.toLocaleDateString(undefined,{weekday:'short'});
 return d.toLocaleDateString(undefined,d.getFullYear()===now.getFullYear()?{month:'short',day:'numeric'}:{month:'short',day:'numeric',year:'numeric'});
}
export function toUint8(base64){const s=atob((base64+'='.repeat((4-base64.length%4)%4)).replace(/-/g,'+').replace(/_/g,'/'));return Uint8Array.from(s,c=>c.charCodeAt(0));}

/** The day chip between messages in a chat, as a phone shows it: Today, Yesterday, the weekday, then the date. */
export function dayChip(x,now=new Date()){
 if(!x)return '';const d=new Date(x);if(Number.isNaN(d.getTime()))return '';
 const day=v=>new Date(v.getFullYear(),v.getMonth(),v.getDate()).getTime();
 const daysAgo=Math.round((day(now)-day(d))/864e5);
 if(daysAgo<=0)return 'Today';
 if(daysAgo===1)return 'Yesterday';
 if(daysAgo<7)return d.toLocaleDateString(undefined,{weekday:'long'});
 return d.toLocaleDateString(undefined,d.getFullYear()===now.getFullYear()?{day:'numeric',month:'long'}:{day:'numeric',month:'long',year:'numeric'});
}
/** Calls render(item) for each item and puts a day chip before the first item of each day. */
export function withDayChips(items,at,render,now=new Date()){
 const out=[];let last='';
 for(const item of items){const label=dayChip(at(item),now);if(label&&label!==last){out.push({chip:label});last=label;}out.push({item});}
 return out.map((e,i)=>e.chip?{key:'day-'+i+'-'+e.chip,chip:e.chip}:{key:null,node:render(e.item)});
}
