import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {financeSummary, dollars} from '../lib/finance-briefing.mjs';

const rows = [
  {name: 'Node 71 Technology Limited', cash: '200856405.93', revenue: '40000000', expenses: '28000000'},
  {name: 'Node 71 Finance Group', cash: '100983561.92', revenue: '20000000', expenses: '13000000'},
  {name: 'Node 71 Infrastructure Group', cash: '67322374.29', revenue: '14000000', expenses: '9000000'},
  {name: 'Node 71 Real Estate Group', cash: '50491780.80', revenue: '10000000', expenses: '6500000'}
];
const month = new Map([['Node 71 Technology Limited', {revenue: 30447140, expenses: 20581211}], ['Node 71 Finance Group', {revenue: 15493151, expenses: 10070548}]]);

test('every company and the group total are always present, however many there are', () => {
  const text = financeSummary(rows, month, 'this month');
  for (const r of rows) assert.match(text, new RegExp(r.name));
  assert.match(text, /Group total \(4 companies\): cash USD 419,654,123/);
  // Small enough to never be cut off.
  assert.ok(text.length < 1600, String(text.length));
});

test('this month is reported separately, and missing months count as zero', () => {
  const text = financeSummary(rows, month, 'this month');
  assert.match(text, /Node 71 Finance Group: cash USD 100,983,562;.*this month revenue USD 15,493,151, costs USD 10,070,548, net USD 5,422,603/);
  assert.match(text, /Node 71 Real Estate Group: .*this month revenue USD 0, costs USD 0, net USD 0/);
  assert.match(text, /this month revenue USD 45,940,291, costs USD 30,651,759, net USD 15,288,532$/);
});

test('bad numbers never become invented figures', () => {
  assert.equal(dollars('abc'), 'unavailable');
  assert.match(financeSummary([{name: 'X', cash: null, revenue: undefined, expenses: 'n/a'}]), /X: cash USD 0/);
  assert.match(financeSummary([]), /Group total \(0 companies\): cash USD 0/);
});

test('finance roles get the summary, not truncated ledger rows', () => {
  const world = readFileSync('backend/src/world.mjs', 'utf8');
  assert.match(world, /financeRole&&needs\.figures\?financeBriefing\(user\.id,world\.timezone\):null/);
  assert.doesNotMatch(world, /evidence\(economy\.companies/);
});

// Seen live: executives called USD 421.8 million "little margin" with no sense of the spending rate.
test('cash cover says how long group cash lasts at the last 30 days of spending', async () => {
  const {cashCover} = await import('../lib/finance-briefing.mjs');
  assert.match(cashCover(421_800_000, 43_924_116), /covers about 10 months at that rate/);
  assert.match(cashCover(3_000_000, 1_000_000), /about 3 months/);
  assert.match(cashCover(1_000_000, 600_000), /between one and two months/);
  assert.match(cashCover(100_000, 200_000), /less than one month/);
  assert.match(cashCover(60_000_000, 1_000_000), /about 5 years/);
  assert.match(cashCover(421_800_000, 193_000), /more than ten years/);
  assert.match(cashCover(5_000_000, 0), /no costs were recorded/);
  assert.match(cashCover(null, undefined), /no costs were recorded.*USD 0/);
});
