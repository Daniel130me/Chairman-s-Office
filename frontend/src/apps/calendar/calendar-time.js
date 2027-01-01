
export function localMeetingTime(){const d=new Date(Date.now()+3600000);return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16);}
export function calendarTime(value,timezone){
 const options={hour:'numeric',minute:'2-digit'};if(timezone)options.timeZone=timezone;
 return new Intl.DateTimeFormat(undefined,options).format(new Date(value));
}
export function calendarDay(value,timezone,options={}){
 const config={...options};if(timezone)config.timeZone=timezone;
 return new Intl.DateTimeFormat(undefined,config).format(new Date(value));
}
/** The phone's own calendar day of a moment, as YYYY-MM-DD, for grouping meetings by day. '' if invalid. */
export function dayKey(value){
 const d=new Date(value);if(Number.isNaN(d.getTime()))return '';
 const pad=n=>String(n).padStart(2,'0');
 return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
}
