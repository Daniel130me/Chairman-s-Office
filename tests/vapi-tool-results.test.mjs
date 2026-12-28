import test from 'node:test';
import assert from 'node:assert/strict';
import {describeSchedule,normalizeChairmanMessage,deterministicMessageKey} from '../lib/vapi-tool-results.mjs';
const contact={name:'Amara Okafor',title:'Chief of Staff'};
// An immediate call waits until the current call ends, so the voice model must not
// claim the new call is already ringing.
test('an assistant callback is described as a call from me, queued until this call ends',()=>{
 const text=describeSchedule({contact,delaySeconds:0},{selfCallback:true});
 assert.match(text,/call from me has been queued/i);
 assert.doesNotMatch(text,/Amara Okafor/);
 assert.match(text,/waits until it ends/i);
 assert.match(text,/do not claim it is ringing/i);
 assert.match(text,/Do not mention apps/i);
});
test('a delegated call names the executive who will call',()=>{
 const text=describeSchedule({contact:{name:'David Okoro',title:'Group CFO'},delaySeconds:0});
 assert.match(text,/call from David Okoro \(Group CFO\) has been queued/i);
 assert.match(text,/do not claim it is ringing/i);
});
test('delayed callbacks distinguish self from delegated executives',()=>{
 assert.match(describeSchedule({contact,delaySeconds:30},{selfCallback:true}),/your callback to the Chairman is set for 30 seconds/i);
 assert.match(describeSchedule({contact,delaySeconds:30}),/Amara Okafor \(Chief of Staff\) will call the Chairman in 30 seconds/i);
});
test('Chairman messages are trimmed, bounded and reject unfinished placeholders',()=>{
 assert.equal(normalizeChairmanMessage('  Debrief\n\nPlease review.  '),'Debrief\n\nPlease review.');
 assert.throws(()=>normalizeChairmanMessage('  '),/empty/i);
 assert.throws(()=>normalizeChairmanMessage('Hello [Chairman’s Name]'),/placeholder/i);
 assert.throws(()=>normalizeChairmanMessage('x'.repeat(3501)),/too long/i);
});
test('message action keys are stable UUIDs and differ across tool calls',()=>{
 const a=deterministicMessageKey('call-1','tool-1');
 assert.match(a,/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
 assert.equal(a,deterministicMessageKey('call-1','tool-1'));
 assert.notEqual(a,deterministicMessageKey('call-1','tool-2'));
});
