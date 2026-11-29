// Isolated database rehearsal helper (read-only).
//
// Usage:
//   node scripts/isolated-db-rehearsal.mjs guard        -> exits 1 unless the target is marked isolated
//   node scripts/isolated-db-rehearsal.mjs fingerprint  -> prints a JSON fingerprint of the database
//   node scripts/isolated-db-rehearsal.mjs compare a.json b.json [--allow-new-tables]
//
// The guard protects production: a rehearsal database must carry a database
// comment containing ISOLATION_MARKER, which an operator sets only on a
// disposable Neon branch. Production never carries it, so destructive
// rehearsal steps (restore, repeated migration) refuse to run there.
//
// Never prints connection strings, user identifiers or message content: the
// fingerprint contains only table names, row counts and MD5 digests.
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {sql,database} from '../backend/src/db.mjs';

export const ISOLATION_MARKER='isolated-preview';

// Money-bearing projections. Fixed column lists keep digests stable when an
// additive migration appends nullable columns to these tables.
const FINANCIAL_PROJECTIONS={
  companies:'id,cash',
  economy_journal:'id,company_id,operation_key,debit,credit,amount',
  inventory_items:'id,company_id,stock_value',
  company_loans:'id,company_id,status,outstanding_principal',
  purchase_orders:'id,status,total,received_total,paid_total,credited_total,returned_total',
  business_invoices:'id,amount,settlement_paid,settlement_credit',
  personal_accounts:'id,balance'
};

export async function isolationMarker(){
  const [r]=await sql("SELECT coalesce(shobj_description(oid,'pg_database'),'') AS marker FROM pg_database WHERE datname=current_database()");
  return r.marker;
}

async function tableExists(name){
  const [r]=await sql("SELECT to_regclass('public.'||$1) IS NOT NULL AS ok",[name]);
  return r.ok;
}

export async function fingerprint(){
  const tables=(await sql("SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename")).map(r=>r.tablename);
  const counts={};
  // Table names come from the catalogue, never from user input; quote them defensively.
  // Schema-qualify: a pooled connection may carry a search_path left by pg_restore.
  for(const t of tables){const [r]=await sql(`SELECT count(*)::bigint AS n FROM public."${t.replaceAll('"','""')}"`);counts[t]=Number(r.n);}
  const financial={};
  for(const [t,cols] of Object.entries(FINANCIAL_PROJECTIONS)){
    if(!await tableExists(t)){financial[t]=null;continue;}
    const wanted=cols.split(',');
    const present=(await sql("SELECT column_name FROM information_schema.columns WHERE table_schema='public' AND table_name=$1",[t])).map(r=>r.column_name);
    const missing=wanted.filter(c=>!present.includes(c));
    // Record a schema mismatch instead of failing the whole fingerprint.
    if(missing.length){financial[t]={missingColumns:missing};continue;}
    const [r]=await sql(`SELECT count(*)::int AS n,coalesce(md5(string_agg(row(${cols})::text,'|' ORDER BY row(${cols})::text)),'') AS digest FROM ${t}`);
    financial[t]={rows:r.n,digest:r.digest};
  }
  const [cash]=await sql('SELECT coalesce(sum(cash),0)::text AS total FROM public.companies');
  return {tables:counts,financial,companyCashTotal:cash.total};
}

// Returns a list of human-readable differences; empty means equivalent.
export function compareFingerprints(before,after,{allowNewTables=false}={}){
  const diffs=[];
  for(const [t,n] of Object.entries(before.tables)){
    if(!(t in after.tables))diffs.push(`table missing after: ${t}`);
    else if(after.tables[t]!==n)diffs.push(`row count changed: ${t} ${n} -> ${after.tables[t]}`);
  }
  for(const t of Object.keys(after.tables))if(!(t in before.tables)&&!allowNewTables)diffs.push(`unexpected new table: ${t}`);
  for(const [t,v] of Object.entries(before.financial)){
    const w=after.financial[t];
    if(JSON.stringify(v)!==JSON.stringify(w))diffs.push(`financial projection changed: ${t}`);
  }
  if(before.companyCashTotal!==after.companyCashTotal)diffs.push(`company cash total changed: ${before.companyCashTotal} -> ${after.companyCashTotal}`);
  return diffs;
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const [command,...rest]=process.argv.slice(2);
  try{
    if(command==='compare'){
      const [a,b]=rest;
      const diffs=compareFingerprints(JSON.parse(readFileSync(a,'utf8')),JSON.parse(readFileSync(b,'utf8')),{allowNewTables:rest.includes('--allow-new-tables')});
      console.log(diffs.length?diffs.join('\n'):'Fingerprints equivalent.');
      if(diffs.length)process.exitCode=1;
    }else if(command==='guard'){
      const marker=await isolationMarker();
      if(!marker.includes(ISOLATION_MARKER)){console.error('Refusing: database is not marked as an isolated rehearsal database.');process.exitCode=1;}
      else console.log('Isolation marker present.');
    }else if(command==='fingerprint'){
      console.log(JSON.stringify(await fingerprint(),null,1));
    }else{
      console.error('Usage: guard | fingerprint | compare a.json b.json [--allow-new-tables]');process.exitCode=2;
    }
  }catch(e){console.error('Rehearsal helper failed:',e.code||e.name);process.exitCode=1;}
  finally{if(command!=='compare')await database().end();}
}
