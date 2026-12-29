import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeAgencyDecision, parseAgencyDecision} from '../lib/character-agency-rules.mjs';

const ids = {grace: '11111111-1111-4111-8111-111111111111', daniel: '22222222-2222-4222-8222-222222222222', co: '33333333-3333-4333-8333-333333333333', src: '44444444-4444-4444-8444-444444444444'};
const scope = {
  actorId: ids.grace,
  contactIds: [ids.grace, ids.daniel],
  contacts: [{id: ids.grace, name: 'Grace Okafor', title: 'Group Human Resources Director', kind: 'internal'}, {id: ids.daniel, name: 'Daniel Mercer', title: 'Group CFO', kind: 'internal'}],
  companies: [{id: ids.co, name: 'Node 71 Technology Limited'}],
  companyIds: [ids.co],
  evidenceIds: [ids.src],
  employees: [], contracts: [], allowGroupReview: false
};
const decide = raw => parseAgencyDecision(normalizeAgencyDecision(raw, scope), scope);

test('a missing or invented evidence id becomes the one permitted id', () => {
  const out = decide({choice: 'inaction', actionType: 'none', title: 'Nothing needed', reason: 'All in order.', evidenceIds: ['made-up'], payload: {}});
  assert.deepEqual(out && out.evidenceIds, [ids.src]);
  assert.ok(decide({choice: 'inaction', actionType: 'none', title: 'Nothing', reason: 'Fine.'}));
});

test('names resolve to ids only when they match exactly one person or company', () => {
  const out = decide({choice: 'consult', actionType: 'communicate', title: 'Check payroll', reason: 'Need figures.', payload: {recipientId: 'Daniel Mercer', body: 'Can you share the payroll figures?', channel: 'text'}});
  assert.equal(out.payload.recipientId, ids.daniel);
  assert.equal(decide({choice: 'consult', actionType: 'communicate', title: 'x', reason: 'y', payload: {recipientId: 'Someone Else', body: 'Hi'}}), null);
  const escalate = decide({choice: 'escalate', actionType: 'communicate', title: 'Raise it', reason: 'He should know.', payload: {recipientId: 'The Chairman', body: 'A word on reviews.'}});
  assert.equal(escalate.payload.recipientId, 'chairman');
});

test('a no-action choice gets the matching action type; act with no action becomes inaction', () => {
  assert.equal(decide({choice: 'refuse', actionType: 'assign-task', title: 'No', reason: 'Not my call.', payload: {}}).actionType, 'none');
  assert.equal(decide({choice: 'act', actionType: 'none', title: 'Hold', reason: 'Nothing to do.'}).choice, 'inaction');
});

test('a missing title is taken from the reason, but real gaps still fail', () => {
  assert.equal(decide({choice: 'defer', actionType: 'none', reason: 'Waiting for the CFO. Then decide.'}).title, 'Waiting for the CFO');
  assert.equal(decide({choice: 'act', actionType: 'expense', title: 'Buy', reason: 'Need it.', payload: {companyId: 'Unknown Co', amount: '100', description: 'x'}}), null);
  // A mismatched label is realigned to the action (a message is a consultation)...
  assert.equal(decide({choice: 'delegate', actionType: 'communicate', title: 't', reason: 'r', payload: {recipientId: ids.daniel, body: 'b'}})?.choice, 'consult');
  // ...but a message to nobody known is still a real gap.
  assert.equal(decide({choice: 'consult', actionType: 'communicate', title: 't', reason: 'r', payload: {recipientId: 'Nobody Known', body: 'b'}}), null);
});

test('a refused decision says which rule refused it', async () => {
  const {parseAgencyDecision} = await import('../lib/character-agency-rules.mjs');
  const why = [];
  assert.equal(parseAgencyDecision({choice: 'act', actionType: 'none', reason: 'r', title: 't', payload: {}}, {evidenceIds: []}, why), null);
  assert.deepEqual(why, ['act-without-action']);
  const shape = [];
  assert.equal(parseAgencyDecision(null, {}, shape), null);
  assert.deepEqual(shape, ['shape:not-object']);
  // Without the array it behaves exactly as before.
  assert.equal(parseAgencyDecision(null, {}), null);
});

test('the shape refusal names the unknown word, made safe to log', () => {
  const why = [];
  parseAgencyDecision({choice: 'Approve!', actionType: 'none'}, {evidenceIds: []}, why);
  assert.deepEqual(why, ['shape:choice=approve']);
  const why2 = [];
  parseAgencyDecision({choice: 'act', actionType: '<script>'}, {evidenceIds: []}, why2);
  assert.deepEqual(why2, ['shape:action=script']);
});

test('common harmless variations are accepted', () => {
  const scope = {evidenceIds: [ids.src], contactIds: [ids.daniel], contacts: [], companyIds: [], companies: []};
  // Wrapped in another object, with action under another name and an underscore.
  const wrapped = normalizeAgencyDecision({decision: {choice: 'Consult', action_type: 'communicate', reason: 'r', title: 't',
    payload: {recipientId: ids.daniel, body: 'b'}}}, scope);
  assert.equal(wrapped.choice, 'consult');
  assert.equal(wrapped.actionType, 'communicate');
  assert.equal(normalizeAgencyDecision({choice: 'delegate', action: 'assign task'}, scope).actionType, 'assign-task');
  assert.equal(normalizeAgencyDecision({choice: 'delegate', type: 'ASSIGN_TASK'}, scope).actionType, 'assign-task');
  // A real top-level decision is never mistaken for a wrapper.
  assert.equal(normalizeAgencyDecision({choice: 'defer', result: {x: 1}}, scope).choice, 'defer');
});

test('a choice label that disagrees with its action follows the action', () => {
  const scope = {evidenceIds: [ids.src], contactIds: [], contacts: [], companyIds: [], companies: []};
  assert.equal(normalizeAgencyDecision({choice: 'delegate', actionType: 'communicate'}, scope).choice, 'consult');
  assert.equal(normalizeAgencyDecision({choice: 'investigate', actionType: 'communicate'}, scope).choice, 'consult');
  assert.equal(normalizeAgencyDecision({choice: 'consult', actionType: 'assign-task'}, scope).choice, 'delegate');
  // Matching pairs and refusals are untouched.
  assert.equal(normalizeAgencyDecision({choice: 'delegate', actionType: 'assign-task'}, scope).choice, 'delegate');
  assert.equal(normalizeAgencyDecision({choice: 'refuse', actionType: 'communicate'}, scope).actionType, 'none');
});

test('a refused agenda decision says which rule refused it', async () => {
  const {parseAgendaDecision} = await import('../lib/character-intelligence.mjs');
  const allowed = {contactIds: [], companyIds: [], goalIds: ['g1'], goalProgress: {g1: 10}, taskIds: [], threadIds: []};
  const a = [];
  assert.equal(parseAgendaDecision({decision: 'Keep going'}, allowed, a), null);
  assert.deepEqual(a, ['decision=keepgoing']);
  const b = [];
  assert.equal(parseAgendaDecision({decision: 'pause', rationale: 'busy', goalId: 'nope'}, allowed, b), null);
  assert.deepEqual(b, ['goal-id']);
  assert.deepEqual(parseAgendaDecision({decision: 'maintain', rationale: 'fine'}, allowed), {decision: 'maintain', goalId: null, rationale: 'fine'});
});

test('an action named in the choice field is filed as the action with its choice', () => {
  const scope = {evidenceIds: [ids.src], contactIds: [], contacts: [], companyIds: [], companies: []};
  const a = normalizeAgencyDecision({choice: 'communicate', actionType: 'none'}, scope);
  assert.deepEqual([a.choice, a.actionType], ['consult', 'communicate']);
  const b = normalizeAgencyDecision({choice: 'assign_task'}, scope);
  assert.deepEqual([b.choice, b.actionType], ['delegate', 'assign-task']);
  const c = normalizeAgencyDecision({choice: 'hire', actionType: 'hire'}, scope);
  assert.deepEqual([c.choice, c.actionType], ['act', 'hire']);
  // A real choice is left alone.
  assert.equal(normalizeAgencyDecision({choice: 'consult', actionType: 'communicate'}, scope).choice, 'consult');
});
