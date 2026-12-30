import {start} from 'workflow/api';
import {worldEngine} from '../workflows/world-engine.js';
import {sql,transaction,uid} from '../backend/src/db.mjs';
import {intervalSeconds} from './schedule.mjs';

// A singleton key replaces date-based workers. A higher revision takes the engine over.
// Each build stamps its own revision (next.config.mjs: ENGINE_BUILD_REVISION, seconds
// since 1970), so every deploy hands over automatically. The hand-raised number below is
// only the floor, for local runs and builds without the stamp.
export const ENGINE_KEY='2000-01-01';
// 33: chairman-handoffs stage added, colleague-audio stage removed.
// 38: decision layer stage 2 (character drives).
// 48: the engine hands itself over to newer deploys (lib/engine-handover.mjs).
// 49: compact prompts for executive conversations and missed-call messages.
// 50: repair unambiguous slips in executive decisions before validating them.
// 51: missed-call follow-ups lapse after six hours.
// 52: background work leaves Groq for live replies.
// 53: thinking models get room to answer.
// 54: lean relevance-based briefings; Groq rotates its free models.
// 55: every writing prompt is told the present moment.
// 56: meeting guests in briefings; briefing section sizes logged.
// 57: provider keys saved in Settings replace the server's keys.
// 58: lean directory and desk for text replies; desk times in local time.
// 59: providers that keep failing are rested longer.
// 60: refused decisions log which rule refused them.
// 61: decision shape refusals name the word; common variations accepted.
// 62: cheaper executive chats (lean briefing, memory from the same answer).
// 63: a decision's choice label follows its action.
// 64: trimmed voicemail and decision briefings; background prompt sizes logged.
// 65: compact memories keep when they happened.
// 66: refused agenda decisions log which rule refused them.
// 67: only keyed providers count; live replies try resting providers last.
// 68: meeting reminders and the Chief of Staff's start call.
// 69: the executive the Chairman calls on speaks first.
// 70: slim meeting briefings; busy meeting rounds pause and resume.
// 71: thanking people does not put them first in a meeting.
// 72: finance roles get a complete, computed figures summary.
// 73: Cloudflare provider; providers ordered by purpose.
// 74: background work waits while every AI provider rests.
// 75: action-in-choice decisions accepted; commercial AI failures labelled.
// 76: standing with the Chairman follows what he does (lib/chairman-standing.mjs).
// 77: missed calls paused while calls are unreliable (lib/call-reliability.mjs).
// 78: moods recounted at night; reactions still wait for daytime.
// 79: real meeting record in briefings, live valuation, easing competitor pressure.
const MANUAL_REVISION=79;
/** The build stamp when present and valid, otherwise the floor. Pure, so it is tested. */
export function engineRevision(stamp,floor=MANUAL_REVISION){
  const built=Number(stamp);
  return Number.isSafeInteger(built)&&built>floor&&built<=2147483647?built:floor;
}
export const ENGINE_REVISION=engineRevision(process.env.ENGINE_BUILD_REVISION);
export async function activateWorldEngine(){
  if(process.env.WORLD_ENGINE_ENABLED!=='true')return {ok:true,enabled:false};
  const day=ENGINE_KEY,token=uid();
  const claimed=await transaction(async q=>{
    const [claim]=await q(`INSERT INTO engine_runs(day,token,revision) VALUES($1,$2,$3)
      ON CONFLICT(day) DO UPDATE SET token=EXCLUDED.token,revision=EXCLUDED.revision,started_at=now(),heartbeat_at=now(),run_id=NULL
      WHERE engine_runs.revision<EXCLUDED.revision OR
      (engine_runs.revision=EXCLUDED.revision AND engine_runs.heartbeat_at<now()-interval '20 minutes')
      RETURNING day`,[day,token,ENGINE_REVISION]);
    if(!claim)return false;
    // Fence the legacy daily workers without removing their history.
    await q("UPDATE engine_runs SET token='retired:'||token,revision=$1 WHERE day<>$2 AND revision=0",[ENGINE_REVISION,day]);
    return true;
  });
  if(!claimed)return {ok:true,alreadyRunning:true};
  try{
    const run=await start(worldEngine,[day,token,intervalSeconds(process.env.WORLD_ENGINE_INTERVAL_SECONDS)]);
    await sql('UPDATE engine_runs SET run_id=$1 WHERE day=$2 AND token=$3',[run.runId,day,token]);
    return {ok:true,runId:run.runId};
  }catch(error){
    // Do not remove an engine record after a potentially ambiguous enqueue result.
    // Let the watchdog reclaim this token only if no worker renews it.
    console.error('World engine start failed',error.code||error.name);
    throw error;
  }
}
