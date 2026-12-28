import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

test('reports reach Mail once, from their author, in the engine', () => {
  const source = read('lib/report-mail.mjs');
  assert.match(source, /'incoming','email'/);
  assert.match(source, /NOT EXISTS\(SELECT 1 FROM messages m WHERE m\.user_id=d\.user_id AND m\.source_document_id=d\.id\)/);
  assert.match(read('lib/migrate.mjs'), /CREATE UNIQUE INDEX IF NOT EXISTS messages_source_document ON messages\(source_document_id\)/);
  assert.match(read('lib/world-engine.mjs'), /runStage\(w,'report-mail',\(\)=>processReportMail\(w\.user_id\)\)/);
  assert.match(read('lib/event-notifications.mjs'), /'mail-received':\{title:'New mail'/);
});

test('phone apps carry no out-of-world explanations', () => {
  for (const file of ['frontend/src/apps/news/News.jsx', 'frontend/src/apps/calendar/CalendarEvent.jsx', 'frontend/src/apps/philanthropy/Philanthropy.jsx', 'frontend/src/apps/board/Boardroom.jsx']) {
    const source = read(file);
    assert.doesNotMatch(source, /info-note|GDELT|Google Calendar|real-world donation|board-hero/, file);
  }
  assert.doesNotMatch(read('lib/economy.mjs'), /Daily modeled|Operating engine|temporary market scenario/);
});

test('payroll catches up completed months only, from the first hire, at most three back', async () => {
  const {duePayrollMonths, payrollMonth} = await import('../lib/auto-payroll.mjs');
  const now = new Date('2026-12-28T12:00:00Z');
  assert.equal(payrollMonth(now, 1), '2026-11');
  assert.equal(payrollMonth(new Date('2026-01-15T00:00:00Z'), 1), '2025-12');
  assert.deepEqual(duePayrollMonths('2026-11-27T21:48:12Z', now), ['2026-11']);
  assert.deepEqual(duePayrollMonths('2025-01-01T00:00:00Z', now), ['2026-09', '2026-10', '2026-11']);
  assert.deepEqual(duePayrollMonths('2026-12-02T00:00:00Z', now), []);
});

test('reports are written up by their author from the facts, then mailed', async () => {
  const {cleanReport, MAX_WRITE_ATTEMPTS} = await import('../lib/report-writing.mjs');
  const {money} = await import('../lib/report-format.mjs');
  assert.equal(money('200498353.88'), 'USD 200,498,353.88');
  assert.equal(money(25555.5), 'USD 25,555.50');
  assert.equal(cleanReport('too short'), null);
  assert.equal(cleanReport('What you asked for: ' + 'x'.repeat(200)), null);
  const memo = 'November payroll came to USD 25,555.55 across nine people. '.repeat(4) + 'Daniel';
  assert.equal(cleanReport(memo), memo.trim());
  assert.equal(MAX_WRITE_ATTEMPTS, 3);
  const writing = read('lib/report-writing.mjs');
  assert.match(writing, /Use only the facts in the fact sheet/);
  assert.match(writing, /UPDATE messages SET body=\$3 WHERE source_document_id=\$1/);
  assert.match(read('lib/report-mail.mjs'), /AND d\.written_at IS NOT NULL/);
  const engine = read('lib/world-engine.mjs');
  assert.ok(engine.indexOf("'report-writing'") < engine.indexOf("'report-mail'"));
});
