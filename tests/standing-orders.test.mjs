import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {parseHandoffIntent, mayContainHandoff} from '../lib/chairman-handoff-rules.mjs';
import {standingOrdersText, standingOrderNote, STANDING_ORDER_RULES} from '../lib/standing-orders.mjs';

test('lasting instructions reach the router', () => {
  for (const text of [
    'Whenever you call me and I can’t pick up, drop me a text',
    'From now on copy Daniel on every deal',
    'Always send me the numbers before 9',
    'Stop calling me during board meetings'
  ]) assert.ok(mayContainHandoff(text), text);
});

test('a standing order needs who and what, and never reports back', () => {
  assert.deepEqual(
    parseHandoffIntent({action: 'standing', assignee: 'you', task: 'Text me whenever I miss your call', reportBack: true, reportInMinutes: 5}),
    {action: 'standing', assignee: 'you', counterpart: '', task: 'Text me whenever I miss your call', reportBack: false, reportInMinutes: null}
  );
  assert.equal(parseHandoffIntent({action: 'standing', assignee: '', task: 'Text me'}), null);
  assert.equal(parseHandoffIntent({action: 'standing', assignee: 'you', task: ''}), null);
});

test('characters see their orders as wishes they may resist', () => {
  assert.equal(standingOrdersText([]), '');
  const text = standingOrdersText([{instruction: 'Text me whenever I miss your call'}]);
  assert.match(text, /"Text me whenever I miss your call"/);
  assert.match(STANDING_ORDER_RULES, /not laws/);
  assert.match(STANDING_ORDER_RULES, /negotiate a version that works for you/);
  assert.match(STANDING_ORDER_RULES, /Unfair ones, or ones piled on/);
  assert.match(STANDING_ORDER_RULES, /last resort/);
  assert.match(standingOrderNote({assignee: {id: 'a', name: 'Amara'}, contactId: 'a'}), /push back/);
  assert.match(standingOrderNote({assignee: {id: 'd', name: 'Daniel'}, contactId: 'a'}), /pass .* on to Daniel/);
});

test('every place a character decides sees their orders and feelings', () => {
  const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
  assert.match(read('lib/character-intelligence.mjs'), /standingOrdersFor\(userId,contactId\)/);
  assert.match(read('lib/character-intelligence.mjs'), /character_drive_state/);
  assert.equal((read('lib/missed-call-messages.mjs').match(/standingInstructions:intelligence\.standingOrders,howYouFeel:intelligence\.feelings/g) || []).length, 2);
  assert.match(read('lib/character-agency.mjs'), /ownStandingInstructions:intelligence\.standingOrders/);
  assert.match(read('backend/src/world.mjs'), /standingOrdersText\(intelligence\.standingOrders\)/);
  assert.match(read('lib/migrate.mjs'), /standingOrdersSchema/);
});

test('a clear future rule is recognised even when it mentions calling', async () => {
  const {setsFutureRule} = await import('../lib/chairman-handoff-rules.mjs');
  assert.ok(setsFutureRule("Amara, from now on, whenever you call me and I can't pick up, send me a text"));
  assert.ok(setsFutureRule('Every time a deal closes, copy Daniel'));
  assert.equal(setsFutureRule('Call me in five minutes'), false);
  assert.equal(setsFutureRule('Tell David to call me'), false);
  const source = readFileSync(new URL('../lib/chairman-handoffs.mjs', import.meta.url), 'utf8');
  assert.match(source, /if \(futureRule && \(!intent \|\| \['none', 'callback'\]\.includes\(intent\.action\)\)\)/);
});
