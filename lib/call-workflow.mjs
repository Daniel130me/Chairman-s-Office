import {start} from 'workflow/api';
import {scheduledCall} from '../workflows/scheduled-call.js';
import {arrangeExecutiveCall,removeScheduledCallJob} from './executive-actions.mjs';
import {recordCallbackHandoff} from './chairman-handoffs.mjs';

export async function scheduleExecutiveCall(options){
  const action=await arrangeExecutiveCall(options);
  if(!action.alreadyScheduled)await shareDelegatedCallback(options,action);
  if(!action.jobId||action.alreadyScheduled)return action;

  try{
    const run=await start(scheduledCall,[action.jobId,action.delaySeconds]);
    return {...action,runId:run.runId};
  }catch{
    await removeScheduledCallJob(action.jobId);
    throw new Error('I could not schedule that call right now. Please try again.');
  }
}

/**
 * "Tell David to call me": record it as a shared handoff, so David knows why he is
 * calling (even if the Chairman rings him first) and whoever passed it on can see it.
 * Kept here, outside the workflow step module, and never allowed to block the call.
 */
async function shareDelegatedCallback(options,action){
  const {userId,worldId,defaultContactId,reason}=options;
  const kind=options.kind||(options.recipient?'delegated-call':'assistant-callback');
  if(kind!=='delegated-call'||!defaultContactId||action.contact?.id===defaultContactId)return;
  await recordCallbackHandoff({
    userId,worldId,assigneeId:action.contact.id,relayedById:defaultContactId,reason,
    operationKey:action.invite?.schedule_key||action.invite?.id||'job:'+action.jobId
  });
}
