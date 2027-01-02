import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {countryOf, easterSunday, islamicDates, publicHolidays, isPublicHoliday, dayNotes} from '../lib/important-dates.mjs';
import {presentMoment} from '../lib/present-moment.mjs';
import {withDateCheck, holidayProblem, HOLIDAY_SLOT} from '../lib/date-check.mjs';

const world = {timezone: 'Africa/Lagos', region: 'Lagos, Nigeria', created_at: '2026-11-26T01:45:26Z'};
const iso = d => d.toISOString().slice(0, 10);

test('the country comes from the world\'s region', () => {
  assert.equal(countryOf('Lagos, Nigeria'), 'NG');
  assert.equal(countryOf('London, United Kingdom'), 'GB');
  assert.equal(countryOf(''), null);
});

test('Nigeria\'s holidays are worked out, including Easter and the Eids', () => {
  assert.equal(iso(easterSunday(2026)), '2026-04-05');
  assert.equal(iso(easterSunday(2027)), '2027-03-28');
  assert.deepEqual(islamicDates(2026, 10, 1).map(iso), ['2026-03-20']);   // Eid al-Fitr 2026
  const names = publicHolidays('NG', 2027).map(h => h.date + ' ' + h.name);
  for (const expected of ["2027-01-01 New Year's Day", '2027-03-26 Good Friday', '2027-03-29 Easter Monday', "2027-05-01 Workers' Day",
    '2027-06-12 Democracy Day', '2027-10-01 Independence Day', '2027-12-25 Christmas Day', '2027-12-26 Boxing Day', '2027-03-09 Eid al-Fitr'])
    assert.ok(names.includes(expected), expected);
  assert.ok(isPublicHoliday('NG', '2027-01-01') && !isPublicHoliday('NG', '2027-01-04'));
  assert.deepEqual(publicHolidays('ZZ', 2027), []);   // a country not defined yet has none, not an error
});

test('business dates and observances are noted on their days', () => {
  assert.deepEqual(dayNotes('2026-12-31', world), ["New Year's Eve", 'financial year end']);
  assert.deepEqual(dayNotes('2027-01-01', world), ["New Year's Day, public holiday"]);
  assert.deepEqual(dayNotes('2027-01-04', world), ['payroll day']);   // first working day of January
  assert.deepEqual(dayNotes('2027-03-31', world), ['quarter end']);
  assert.deepEqual(dayNotes('2027-11-26', world), ['group founding anniversary (1 year)']);
  assert.deepEqual(dayNotes('2027-01-13', world), []);
});

test('everyone sees the important dates in the coming days', () => {
  const line = presentMoment(world, new Date('2026-12-31T21:20:00Z'));
  assert.match(line, /Thu 31 Dec 2026 \(New Year's Eve; financial year end\), Fri 1 Jan 2027 \(New Year's Day, public holiday\), Sat 2 Jan 2027, Sun 3 Jan 2027, Mon 4 Jan 2027 \(payroll day\)/);
});

test('a meeting slot on a public holiday is rewritten once, and kept if it stays', async () => {
  const today = new Date('2026-12-31T21:20:00Z');
  const holiday = day => isPublicHoliday('NG', day);
  assert.equal(holidayProblem('Can we meet on Friday 1 January?', today, holiday), HOLIDAY_SLOT);
  assert.equal(holidayProblem('Happy New Year on Friday 1 January!', today, holiday), null);   // a greeting, not a slot
  const fixed = await withDateCheck(async note => note ? 'Can we meet Monday 4 January?' : 'Can we meet on Friday 1 January?', {today, isHoliday: holiday});
  assert.equal(fixed, 'Can we meet Monday 4 January?');
  assert.equal(await withDateCheck(async () => 'Can we meet on Friday 1 January? It is urgent.', {today, isHoliday: holiday}), 'Can we meet on Friday 1 January? It is urgent.');
});

test('no routine briefing on a public holiday; replies and calls know the holidays', () => {
  assert.ok(readFileSync('lib/world-engine.mjs', 'utf8').includes('if(chief&&!holiday)for(const [kind,time,subject]'));
  // Both text reply paths build their checks in replyChecks, which knows the holidays.
  const world = readFileSync('backend/src/world.mjs', 'utf8');
  assert.match(world, /isHoliday:day=>isPublicHoliday\(countryOf\(world\.region\),day\)/);
  assert.equal((world.match(/replyChecks\(\{world:w,/g) || []).length, 2);
  assert.ok(readFileSync('lib/colleague-calls.mjs', 'utf8').includes('region:world?.region'));
});


test('payroll goes out on the first working day, never a weekend or public holiday', async () => {
  const {firstWorkingDay, isWorkingDay} = await import('../lib/important-dates.mjs');
  assert.equal(firstWorkingDay('NG', 2027, 1), '2027-01-04');
  assert.equal(firstWorkingDay('NG', 2027, 2), '2027-02-01');
  assert.ok(!isWorkingDay('NG', '2027-01-02') && isWorkingDay('NG', '2027-01-04'));
  assert.ok(readFileSync('lib/auto-payroll.mjs', 'utf8').includes("if (world && !isWorkingDay(countryOf(world.region), today)) return 0;"));
});
