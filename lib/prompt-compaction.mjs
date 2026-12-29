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
