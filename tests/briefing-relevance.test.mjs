import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {briefingNeeds, relevantMemories, keywords} from '../lib/briefing-relevance.mjs';

test('a simple acknowledgement needs only the core', () => {
  const needs = briefingNeeds('Thanks Amara, sounds good');
  assert.deepEqual(Object.values(needs).filter(Boolean), []);
});

test('each kind of question pulls in its section, and only that', () => {
  assert.deepEqual(briefingNeeds('How is our cash position?'), {figures: true, reports: false, news: false, tasks: false, relationships: false});
  assert.equal(briefingNeeds('Walk me through your findings').reports, true);
  assert.equal(briefingNeeds('What is the market saying about the naira?').news, true);
  assert.equal(briefingNeeds('Where are we with the Helix job?').tasks, true);
});

test('names and report titles mentioned pull in relationships and reports', () => {
  assert.equal(briefingNeeds('Did you speak to Daniel?', [], {colleagueNames: ['Daniel Mercer']}).relationships, true);
  assert.equal(briefingNeeds('What about Infrastructure then?', [], {reportTitles: ['Financial review · Node 71 Infrastructure Group']}).reports, true);
});

test('the last few lines of the conversation count, so a follow-up keeps its context', () => {
  const history = [{direction: 'outgoing', body: 'How is the payroll looking?'}, {direction: 'incoming', body: 'Paid in full.'}];
  assert.equal(briefingNeeds('And next month?', history).figures, true);
});

test('memories sharing words with the message come first, then the rest in order', () => {
  const memories = [{content: 'Board approved the budget'}, {content: 'Helix is poaching engineers in Lagos'}, {content: 'Chairman missed the briefing'}];
  assert.deepEqual(relevantMemories(memories, 'Any news on Helix poaching?', 2).map(m => m.content), ['Helix is poaching engineers in Lagos', 'Board approved the budget']);
  assert.ok(keywords('What about Helix?').has('helix'));
  assert.equal(keywords('What about the week?').size, 0);
});

test('texts, late replies and meetings use the lean briefing; calls keep the full one', () => {
  const world = readFileSync(new URL('../backend/src/world.mjs', import.meta.url), 'utf8');
  assert.match(world, /characterPrompt\(user,c,history,w,\{focus:body,facts\}\)/);
  assert.match(world, /characterPrompt\(user,c,history,w,\{focus:outgoing\.body,facts\}\)/);
  assert.match(world, /characterPrompt\(user,c,history\.reverse\(\),w,\{voice:true\}\)/);
  assert.match(world, /const lean=!voice&&typeof focus==='string';/);
});
