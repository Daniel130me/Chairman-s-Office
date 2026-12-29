import {runMeetingRound} from '../backend/src/world.mjs';
import {MEETING_MAX_WAITS} from '../lib/meeting-session.mjs';
import {sleep} from 'workflow';

// One board meeting round. When every AI provider is busy, the round pauses durably
// (no server held open) and resumes with the same speaker; after MEETING_MAX_WAITS
// pauses it finishes with whoever has spoken, and the rest can be resumed by hand.
export async function meetingRoundWorkflow(roundId,userId){
 "use workflow";
 for(let pause=0;pause<MEETING_MAX_WAITS;pause++){
  const result=await runRoundStep(roundId,userId,true);
  if(result?.status!=='waiting')return result;
  await sleep(result.waitMs);
 }
 return runRoundStep(roundId,userId,false);
}

async function runRoundStep(roundId,userId,deferWhenBusy){
 "use step";
 return runMeetingRound(roundId,userId,{deferWhenBusy});
}
