// The call-log entry for a call that dropped before anyone spoke.
// It reads like a phone's call log, never like a system report: the technical
// cause is stored separately (calls.failure_type / failure_stage / failure_detail)
// for diagnostics and is deliberately kept out of what the player reads.
export function failedCallSummary(){
 return 'Call didn’t connect. Nothing was discussed, so no decisions, commitments or follow-ups were made.';
}

const shortText=(value,max)=>typeof value==='string'&&value.trim()?value.trim().replace(/\s+/g,' ').slice(0,max):null;
/** Sanitises client-reported call diagnostics before they are stored. */
export function callDiagnostics(body){
 const raw=body?.failure&&typeof body.failure==='object'?body.failure:null;
 const failure=raw?{type:shortText(raw.type,60),stage:shortText(raw.stage,60),detail:shortText(raw.detail,400)}:null;
 const id=typeof body?.vapiCallId==='string'&&/^[A-Za-z0-9-]{8,64}$/.test(body.vapiCallId)?body.vapiCallId:null;
 return {failure:failure&&(failure.type||failure.stage||failure.detail)?failure:null,vapiCallId:id};
}
