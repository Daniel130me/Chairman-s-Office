function normalized(value){return String(value||'').trim().toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();}
function firstName(value){return normalized(value).split(' ')[0]||'';}
export function parseFollowup(result,{callerName=''}={}){
 if(!result||typeof result.leaveMessage!=='boolean')return null;
 if(!result.leaveMessage)return {leaveMessage:false};
 const body=typeof result.body==='string'?result.body.trim():'';
 if(!body||body.length>2000)return null;
 if(/(?:\+?\d[\d\s().-]{6,}\d)/.test(body))return null;
 if(/\[(?:chairman|name|phone|number|insert|recipient)[^\]]*\]/i.test(body))return null;
 const greeting=body.match(/^(?:hi|hello|dear)\s+([^,!.]+)/i);
 if(greeting&&(normalized(greeting[1])===normalized(callerName)||firstName(greeting[1])===firstName(callerName)))return null;
 const introduction=body.match(/\bthis is\s+([A-Z][A-Za-z'-]+)/i);
 if(introduction&&firstName(introduction[1])!==firstName(callerName))return null;
 if(/\bcall me at\b|\bmy number is\b/i.test(body))return null;
 return {leaveMessage:true,body,mode:result.mode==='voicemail'?'voicemail':'text'};
}
// Deterministic voicemail used only when the model output is unusable.
// Phrased as a person leaves a voicemail; recipient fields are kept for API compatibility.
export function fallbackFollowup({recipientName='',recipientTitle='Chairman',reason='',callDirection='incoming',callerName=''}={}){
 const first=String(callerName||'').trim().replace(/^(dr|mr|mrs|ms|prof)\.?\s+/i,'').split(/\s+/)[0];
 const hello=first?'Hi, it’s '+first+'.':'Hi, sorry I missed you.';
 if(callDirection==='outgoing'){
  return {leaveMessage:true,mode:'voicemail',body:'Sorry I missed your call, I couldn’t pick up just then. What did you need? I’ll try you again shortly.'};
 }
 let detail=String(reason||'').trim();
 const action=detail.match(/^.*?\b(?:would like to|wants to|needs to|is calling to)\s+(.+)$/i);
 const direction=detail.match(/\b(?:needs your direction|wants your view) on\s+(.+)$/i);
 if(action)detail=action[1];
 else if(direction)detail=(/wants your view/i.test(detail)?'get your view on ':'get your direction on ')+direction[1];
 else detail='';
 detail=detail.replace(/[.!?]+$/,'').trim();
 if(detail)detail=detail[0].toLowerCase()+detail.slice(1);
 const body=detail
  ?hello+' I was calling to '+detail+'. Call me back when you get a chance.'
  :hello+' I was trying to reach you. Call me back when you get a chance.';
 return {leaveMessage:true,mode:'voicemail',body};
}
