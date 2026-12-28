import test from 'node:test';
import assert from 'node:assert/strict';
import {failedCallSummary} from '../lib/call-summary-rules.mjs';
test('a failed call with no transcript is logged truthfully, like a phone call log',()=>{
 const summary=failedCallSummary();
 assert.match(summary,/didn’t connect/i);
 assert.match(summary,/no decisions, commitments or follow-ups/i);
});
test('the call log never exposes the technical cause',()=>{
 assert.doesNotMatch(failedCallSummary(),/vapi|microphone-preflight|assistant|transcript|voice connection/i);
});
