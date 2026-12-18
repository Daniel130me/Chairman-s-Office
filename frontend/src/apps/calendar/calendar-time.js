
export function localMeetingTime(){const d=new Date(Date.now()+3600000);return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16);}
export function calendarTime(value,timezone){
 const options={hour:'numeric',minute:'2-digit'};if(timezone)options.timeZone=timezone;
 return new Intl.DateTimeFormat(undefined,options).format(new Date(value));
}
export function calendarDay(value,timezone,options={}){
 const config={...options};if(timezone)config.timeZone=timezone;
 return new Intl.DateTimeFormat(undefined,config).format(new Date(value));
}
