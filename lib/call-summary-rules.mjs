export function failedCallSummary(failureReason=''){
 const detail=String(failureReason||'').replace(/[\r\n]+/g,' ').trim().slice(0,220);
 return 'Voice connection failed before the conversation began. '+(detail?'Connection detail: '+detail+'. ':'')+'No transcript was captured; no decisions, commitments or follow-ups were made.';
}

const shortText=(value,max)=>typeof value==='string'&&value.trim()?value.trim().replace(/\s+/g,' ').slice(0,max):null;
/** Sanitises client-reported call diagnostics before they are stored. */
export function callDiagnostics(body){
 const raw=body?.failure&&typeof body.failure==='object'?body.failure:null;
 const failure=raw?{type:shortText(raw.type,60),stage:shortText(raw.stage,60),detail:shortText(raw.detail,400)}:null;
 const id=typeof body?.vapiCallId==='string'&&/^[A-Za-z0-9-]{8,64}$/.test(body.vapiCallId)?body.vapiCallId:null;
 return {failure:failure&&(failure.type||failure.stage||failure.detail)?failure:null,vapiCallId:id};
}
