import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {CAPACITY_PATIENCE_HOURS} from '../lib/colleague-calls.mjs';

const src = readFileSync('lib/colleague-calls.mjs', 'utf8');

test('a call the Chairman asked for is written with his own capacity, Cloudflare first', () => {
  assert.ok(src.includes("provider(system,prompt,{...options,purpose:'text'})"));
  assert.ok(src.includes('processOneColleagueCall(userId,call,callProvider)'));
});

test('waiting for AI capacity gives the try back, for a limited time', () => {
  assert.equal(CAPACITY_PATIENCE_HOURS, 24);
  assert.ok(src.includes("error.code==='AUTONOMY_LIMIT'||waitingForCapacity(call)"));
  assert.ok(src.includes('backgroundWaitingForCapacity(now)&&now-Date.parse(call.started_at)<CAPACITY_PATIENCE_HOURS*3600_000'));
});
