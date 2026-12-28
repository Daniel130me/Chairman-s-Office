import test from 'node:test';
import assert from 'node:assert/strict';
import {toLocalInput, fromLocalInput, initialValues, missingRequired, collectValues, invalidFields, invalidMessage, normalizeNumber} from '../frontend/src/ui/sheet/sheet-fields.js';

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

test('amounts accept typed separators and come back as plain decimals', () => {
  const fields = [{name: 'proceeds', type: 'money', required: true}, {name: 'value', type: 'number'}];
  assert.deepEqual(invalidFields(fields, {proceeds: '$1,250,000', value: '-3.5'}), []);
  assert.deepEqual(collectValues(fields, {proceeds: ' $1,250,000 ', value: '-3.5'}), {proceeds: '1250000', value: '-3.5'});
  assert.equal(normalizeNumber('2 500.75'), '2500.75');
});

test('non-numbers and negative amounts are caught before they reach the server', () => {
  const fields = [{name: 'proceeds', type: 'money'}, {name: 'value', type: 'number'}, {name: 'note'}];
  assert.deepEqual(invalidFields(fields, {proceeds: 'abc', value: '1.2.3', note: 'abc'}), ['proceeds', 'value']);
  assert.deepEqual(invalidFields(fields, {proceeds: '-100', value: '', note: ''}), ['proceeds']);
  // A blank optional amount is not "invalid"; missingRequired handles blanks.
  assert.deepEqual(invalidFields(fields, {proceeds: '', value: '', note: ''}), []);
  assert.match(invalidMessage({type: 'money'}), /amount/);
});

test('a select without a default starts on its first option', () => {
  const fields = [{name: 'kind', type: 'select', required: true, options: [{value: 'observation', label: 'Observation'}, {value: 'document', label: 'Document'}]}];
  assert.deepEqual(initialValues(fields), {kind: 'observation'});
  assert.deepEqual(missingRequired(fields, initialValues(fields)), []);
});

test('a required amount made only of separators counts as blank', () => {
  assert.deepEqual(missingRequired([{name: 'amount', type: 'money', required: true}], {amount: ' $ , '}), ['amount']);
});

test('a decimal being typed is not flagged halfway through', () => {
  const fields = [{name: 'amount', type: 'money'}];
  assert.deepEqual(invalidFields(fields, {amount: '12.'}), []);
  assert.deepEqual(invalidFields(fields, {amount: '.5'}), []);
  assert.deepEqual(invalidFields(fields, {amount: '.'}), ['amount']);
});
