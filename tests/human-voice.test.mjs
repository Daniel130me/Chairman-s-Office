import test from 'node:test';
import assert from 'node:assert/strict';
import {toPlainText} from '../lib/plain-text.mjs';
import {humanizeCharacterText,addressesSelf,colleagueCallReportText,HUMAN_VOICE_RULES} from '../lib/human-voice.mjs';

test('plain text removes Markdown but keeps the words, numbers and ordinary symbols',()=>{
  assert.equal(toPlainText('## Summary\n- **Tuesday 10 am** works\n- [Report](https://x.y) attached'),'Summary\nTuesday 10 am works\nReport attached');
  assert.equal(toPlainText('5 * 3 = 15, file_name and snake_case stay'),'5 * 3 = 15, file_name and snake_case stay');
  assert.equal(toPlainText('| Item | Cost |\n|---|---|\n| Fuel | 20 |'),'Item, Cost\nFuel, 20');
  assert.equal(toPlainText('1. First\n2. Second'),'1. First\n2. Second');
  assert.equal(toPlainText(null),'');
});

test('assistant clichés and product references are removed from real messages',()=>{
  const n={speakerName:'Amara Okafor'};
  assert.equal(humanizeCharacterText('Certainly, Chairman. I have scheduled my callback for 45 seconds. It will arrive as an incoming call in Chairman’s Office.',n),'I have scheduled my callback for 45 seconds.');
  assert.equal(humanizeCharacterText('Thank you for confirming. I will send the invitation for Tuesday. If there\'s anything specific you would like included, please let me know.',n),'Thank you for confirming. I will send the invitation for Tuesday.');
  assert.equal(humanizeCharacterText('Amara Okafor reporting back to the Chairman.\n\nPriya agreed.',n),'Priya agreed.');
  assert.equal(humanizeCharacterText('Here are my notes.\n\n— Amara Okafor',n),'Here are my notes.');
});

test('humanizing never empties a short genuine reply or changes honest content',()=>{
  assert.equal(humanizeCharacterText('Understood.',{speakerName:'Amara Okafor'}),'Understood.');
  assert.equal(humanizeCharacterText('Not yet. Nothing is booked.',{}),'Not yet. Nothing is booked.');
  assert.equal(humanizeCharacterText('',{}),'');
});

test('voicemails and emails may identify the sender naturally',()=>{
  assert.equal(humanizeCharacterText('Julian here. The review is done.',{speakerName:'Julian Hart',channel:'voicemail'}),'Julian here. The review is done.');
  assert.equal(humanizeCharacterText('Julian here. The review is done.',{speakerName:'Julian Hart',channel:'chat'}),'The review is done.');
});

test('messages written from the wrong side are detected',()=>{
  assert.equal(addressesSelf('Hi Priya, I’d like to explore how Crown Meridian can support you.','Priya Nair'),true);
  assert.equal(addressesSelf('Good evening, Dr. Kovács. Thank you for reaching out.','Dr. Elena Kovács'),true);
  assert.equal(addressesSelf('Good morning, Oluwagbenga. Quick one on financing.','Priya Nair'),false);
  assert.equal(addressesSelf('Hello, I would like to discuss an investment.','Aisha Rahman'),false);
});

test('colleague call reports read like a short note and state only recorded facts',()=>{
  const done=colleagueCallReportText({recipientName:'Priya Nair',outcome:'completed',recipientLastWords:'**Tuesday 10am** works.',meeting:{requested:true,confirmedAt:'Tue 1 Dec, 10:00 CET'}});
  assert.equal(done,'Just spoke to Priya. Priya said: “Tuesday 10am works.” We’ve agreed Tue 1 Dec, 10:00 CET. It’s in your calendar.');
  const missed=colleagueCallReportText({recipientName:'Dr. Elena Kovács',outcome:'missed',followupLeft:true,meeting:{requested:true,issue:'We didn’t actually speak.'}});
  assert.equal(missed,'I tried Elena but there was no answer. I’ve left a message. Nothing is in your calendar yet: we didn’t actually speak.');
  assert.doesNotMatch(done+missed,/reporting back|Chairman’s Office|transcript|\*\*/);
});

test('shared voice rules forbid the known machine tells',()=>{
  for(const phrase of ['Markdown','Certainly','AI','simulation','sign your own name'])assert.match(HUMAN_VOICE_RULES,new RegExp(phrase));
});

import {formatRecords,reportHeader} from '../lib/report-format.mjs';
test('reports list evidence as readable lines instead of JSON',()=>{
  const text=formatRecords([{id:'x',title:'Northstar supply',counterparty:'Northstar',value:'1200000',status:'active',created_at:'2026-11-03T10:00:00Z'}]);
  assert.equal(text,'1. Northstar supply. Counterparty: Northstar; value: USD 1,200,000; status: active; created at: 3 Nov 2026');
  assert.equal(formatRecords([],'Nothing open.'),'Nothing open.');
  assert.doesNotMatch(text,/[{}"]/);
  assert.match(reportHeader({preparedBy:'Julian Hart',role:'General Counsel',instructions:'Review contracts.',now:new Date('2026-11-29T09:00:00Z')}),/^Prepared by Julian Hart, General Counsel, on 29 Nov 2026\./);
});

test('concrete offers survive; only generic filler closers are removed',()=>{
  assert.equal(humanizeCharacterText('She agreed. Let me know if you want me to call her.',{}),'She agreed. Let me know if you want me to call her.');
  assert.equal(humanizeCharacterText('She agreed. Let me know if you need anything else.',{}),'She agreed.');
});

import {readFileSync} from 'node:fs';
test('character agenda loads goals before queries that depend on them (regression: ReferenceError each tick)',()=>{
  const src=readFileSync(new URL('../lib/character-intelligence.mjs',import.meta.url),'utf8');
  const fn=src.slice(src.indexOf('export async function processCharacterAgenda'));
  const goalsDeclared=fn.indexOf('const goals=await sql(');
  assert.ok(goalsDeclared>0,'goals must be awaited on their own');
  assert.ok(fn.indexOf('goals.map(g=>g.id)')>goalsDeclared);
  assert.doesNotMatch(fn.slice(0,fn.indexOf('const activeGoals')),/const \[goals,/);
});
