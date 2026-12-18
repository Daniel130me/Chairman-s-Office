import test from 'node:test';
import assert from 'node:assert/strict';
import {toLocalInput, fromLocalInput, initialValues, missingRequired, collectValues} from '../frontend/src/ui/sheet/sheet-fields.js';

test('datetime fields round-trip between ISO and the device time zone', () => {
  const iso = '2026-12-19T09:30:00.000Z';
  const local = toLocalInput(iso);
  assert.match(local, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
  assert.equal(fromLocalInput(local), iso);
  assert.equal(toLocalInput(''), '');
  assert.equal(toLocalInput('not a date'), '');
  assert.equal(fromLocalInput(''), '');
});

test('forms start from their defaults and report blank required fields', () => {
  const fields = [
    {name: 'amount', type: 'money', defaultValue: 12.5, required: true},
    {name: 'reason', type: 'textarea', required: true},
    {name: 'returnAt', type: 'datetime', required: false}
  ];
  const values = initialValues(fields);
  assert.deepEqual(values, {amount: '12.5', reason: '', returnAt: ''});
  assert.deepEqual(missingRequired(fields, values), ['reason']);
  assert.deepEqual(missingRequired(fields, {...values, reason: '   '}), ['reason']);
  assert.deepEqual(missingRequired(fields, {...values, reason: 'Board asked'}), []);
});

test('answers come back trimmed, with an empty optional date left empty', () => {
  const fields = [{name: 'reason'}, {name: 'returnAt', type: 'datetime'}];
  assert.deepEqual(collectValues(fields, {reason: '  Weather  ', returnAt: ''}), {reason: 'Weather', returnAt: ''});
});
