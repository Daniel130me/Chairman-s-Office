import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {liveValuation, withLiveValuation, PACE_FLOOR, PACE_CEILING} from '../lib/company-valuation.mjs';

// Node 71 Technology's real figures on 30 December 2026.
const tech = {base_valuation: '1750000000', annual_sales_assumption: '390000000.00', recent_revenue: '31515632.85',
  recent_days: 30, cash: '201185026.34', opening_cash: '190000000.00'};

test('valuation follows the recent sales pace and the cash built since the start', () => {
  const {valuation, sales_pace} = liveValuation(tech);
  const pace = 31515632.85 / 30 * 365;
  assert.equal(sales_pace, Math.round(pace * 100) / 100);
  assert.ok(Math.abs(valuation - (1750000000 * pace / 390000000 + 11185026.34)) < 0.01);
  assert.ok(valuation < 1750000000 && valuation > 1700000000);
});

test('better sales or more cash raise it; worse lower it', () => {
  const base = liveValuation(tech).valuation;
  assert.ok(liveValuation({...tech, recent_revenue: '40000000'}).valuation > base);
  assert.ok(liveValuation({...tech, cash: '150000000'}).valuation < base);
});

test('one huge month or a dry month moves it within limits, and it never goes below zero', () => {
  assert.equal(liveValuation({...tech, recent_revenue: '1e12', cash: '190000000'}).valuation, 1750000000 * PACE_CEILING);
  assert.equal(liveValuation({...tech, recent_revenue: '0', cash: '190000000'}).valuation, 1750000000 * PACE_FLOOR);
  assert.equal(liveValuation({...tech, recent_revenue: '0', cash: '0', opening_cash: '1e12'}).valuation, 0);
});

test('without a starting sales figure or any days yet, it is the start plus the cash change', () => {
  assert.deepEqual(liveValuation({...tech, annual_sales_assumption: '0'}), {valuation: 1761185026.34, sales_pace: null});
  assert.equal(liveValuation({...tech, recent_days: 0}).sales_pace, null);
  assert.deepEqual(liveValuation({}), {valuation: 0, sales_pace: null});
});

test('rows keep the starting valuation and carry the live one as text, like other money fields', () => {
  const row = withLiveValuation({...tech, valuation: '1750000000'});
  assert.equal(row.base_valuation, '1750000000');
  assert.equal(typeof row.valuation, 'string');
  assert.notEqual(row.valuation, '1750000000');
});

test('every reader gets the live figure from one place', () => {
  const economy = readFileSync('lib/economy.mjs', 'utf8');
  assert.ok(economy.includes('.map(withLiveValuation)'));
  assert.ok(!economy.includes('SELECT c.name,c.sector,c.valuation,e.annual_sales_assumption'));
});
