import test from 'node:test';
import assert from 'node:assert/strict';
import {compareFingerprints} from '../scripts/isolated-db-rehearsal.mjs';

const base=()=>({tables:{companies:2,economy_journal:5},financial:{companies:{rows:2,digest:'aa'}},companyCashTotal:'1000'});

test('identical fingerprints are equivalent',()=>{
  assert.deepEqual(compareFingerprints(base(),base()),[]);
});

test('additive migration may add tables only when explicitly allowed',()=>{
  const after=base();after.tables.new_table=0;
  assert.equal(compareFingerprints(base(),after).length,1);
  assert.deepEqual(compareFingerprints(base(),after,{allowNewTables:true}),[]);
});

test('row loss, balance drift and dropped tables are always reported',()=>{
  const after=base();
  after.tables.economy_journal=4;
  after.financial.companies.digest='bb';
  after.companyCashTotal='1025';
  delete after.tables.companies;
  const diffs=compareFingerprints(base(),after,{allowNewTables:true});
  assert.equal(diffs.length,4);
  assert.ok(diffs.some(d=>d.includes('table missing after: companies')));
  assert.ok(diffs.some(d=>d.includes('company cash total changed')));
});
