// Shared trimming for AI prompts about one character (decisions, conversations,
// missed-call messages). Pure: no I/O.

// An AI prompt about a character must fit free-tier providers (roughly 20,000
// characters), so it carries the substance of each record without bookkeeping fields such as links,
// retrieval times and ids. Validation still uses the full records.
export const PROMPT_MEMORY_LIMIT=10;
export const PROMPT_RELATIONSHIP_LIMIT=6;
export const PROMPT_SIGNAL_LIMIT=6;
const pick=(row,keys)=>Object.fromEntries(keys.filter(k=>row?.[k]!==undefined&&row?.[k]!==null).map(k=>[k,row[k]]));
export function compactCharacterContext(intelligence,external){
 return {
  memories:(intelligence.memories||[]).slice(0,PROMPT_MEMORY_LIMIT).map(m=>pick(m,['content','occurred_at','epistemic_status','confidence','source_character_name','access_scope'])),
  relationships:(intelligence.relationships||[]).slice(0,PROMPT_RELATIONSHIP_LIMIT).map(r=>pick(r,['name','title','relationship_label','trust','respect','loyalty','tension'])),
  external:{
   asOf:external?.asOf,region:external?.region,rules:external?.rules,
   signals:(external?.signals||[]).slice(0,PROMPT_SIGNAL_LIMIT).map(x=>pick(x,['label','value','unit','freshness'])),
   news:(external?.news||[]).map(x=>pick(x,['headline','publisher','freshness']))
  }
 };
}

/**
 * The psychology profile without what the same prompt already carries elsewhere:
 *  - memoryContext: bookkeeping about memories that are sent in full as memories;
 *  - externalDataQuality: repeated in the news context;
 *  - foundationalTraits: the traits again (constitution.traits holds the current ones);
 *  - deliberationGuide's copies of duty, motives and values (all in constitution);
 *  - socialInfluences: the relationships again, by id (sent by name as relationships);
 *  - task ids inside pressures (the counts and kinds stay).
 * The rules and resistance score the guide adds are kept. Measured live: 4,200-5,100
 * characters per decision prompt, about a third of it repeats. Pure.
 */
export function compactPsychology(psychology){
 if(!psychology||typeof psychology!=='object')return psychology;
 const {memoryContext,externalDataQuality,foundationalTraits,deliberationGuide,socialInfluences,pressures,...rest}=psychology;
 if(Array.isArray(pressures))rest.pressures=pressures.map(({sourceIds,...p})=>p);
 if(!deliberationGuide)return rest;
 const {professionalDuty,personalMotives,competingValues,...guide}=deliberationGuide;
 return {...rest,deliberationGuide:guide};
}

/** How much of a finished task's outcome a goal review reads: enough to see what was done. */
export const AGENDA_OUTCOME_CHARS=500;

/**
 * The goal-review prompt's records in substance: memories without bookkeeping fields
 * (same number), each task outcome capped, and news with its date kept (the review cites
 * source and date). Task ids stay: the answer is checked against them. Pure.
 */
export function compactAgendaRecords({memories=[],tasks=[],external=null}){
 return {
  memories:memories.map(m=>pick(m,['content','occurred_at','epistemic_status','confidence','source_character_name','access_scope'])),
  tasks:tasks.map(t=>({...pick(t,['id','title','status','completed_at']),...(t.detail?{detail:String(t.detail).slice(0,AGENDA_OUTCOME_CHARS)}:{}),...(t.outcome?{outcome:String(t.outcome).slice(0,AGENDA_OUTCOME_CHARS)}:{})})),
  external:external&&{
   asOf:external.asOf,region:external.region,rules:external.rules,
   signals:(external.signals||[]).slice(0,PROMPT_SIGNAL_LIMIT).map(x=>pick(x,['label','value','unit','freshness','observedAt'])),
   news:(external.news||[]).map(x=>pick(x,['headline','publisher','publishedAt','freshness']))
  }
 };
}
