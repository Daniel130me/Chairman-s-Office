import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {standingAfter, netChange, changedNothing, STANDING_DELTAS, DAILY_CAP} from '../lib/chairman-standing-rules.mjs';
import {standingChange} from '../frontend/src/ui/format.js';

const person = {trust: 50, respect: 50, tension: 10, loyalty: 50, reputation: 50};

test('what the Chairman does moves standing in the expected direction', () => {
  assert.deepEqual(standingAfter(person, 'call-missed').applied, {trust: -1, respect: 0, tension: 2, loyalty: -1, reputation: 0});
  assert.deepEqual(standingAfter(person, 'proposal-approved').applied, {trust: 2, respect: 1, tension: -1, loyalty: 2, reputation: 0});
  assert.equal(standingAfter(person, 'work-delivered').applied.reputation, 1);
  assert.ok(standingAfter(person, 'assessment-negative').applied.loyalty < 0);
  assert.ok(standingAfter(person, 'neglected').applied.loyalty < 0);
  // Every kind changes something, and no step is bigger than 3.
  for (const kind of Object.keys(STANDING_DELTAS)) {
    const r = standingAfter(person, kind);
    assert.ok(!changedNothing(r.applied), kind);
    assert.ok(Object.values(r.applied).every(v => Math.abs(v) <= 3), kind);
  }
});

test('unknown kinds change nothing and missing figures start from defaults', () => {
  assert.equal(standingAfter(person, 'made-up'), null);
  const r = standingAfter({}, 'call-held');
  assert.deepEqual(r.before, {trust: 60, respect: 55, tension: 10, loyalty: 55, reputation: 55});
  assert.equal(r.after.trust, 61);
});

test('figures stay between 0 and 100', () => {
  assert.equal(standingAfter({...person, trust: 0, loyalty: 0}, 'call-missed').after.trust, 0);
  assert.equal(standingAfter({...person, tension: 100}, 'call-declined').after.tension, 100);
  assert.equal(standingAfter({...person, trust: 100}, 'proposal-approved').after.trust, 100);
});

test('a bad day dents a relationship but stops at the daily limit, in each direction', () => {
  let state = {...person}, used = {}, rows = [];
  for (let i = 0; i < 10; i++) {
    const r = standingAfter(state, 'call-missed', used);
    rows.push({before_state: r.before, after_state: r.after});
    state = r.after; used = netChange(rows);
  }
  assert.equal(state.trust, 50 - DAILY_CAP);
  assert.equal(state.tension, 10 + DAILY_CAP);
  // Good news the same day can still lift trust: the limit is per direction.
  assert.equal(standingAfter(state, 'call-held', used).applied.trust, 1);
  // A fully capped event is recorded but changes nothing.
  assert.ok(changedNothing(standingAfter(state, 'message-ignored', used).applied));
});

test('the card names what moved, never numbers', () => {
  assert.equal(standingChange({trust: 50, loyalty: 50, tension: 10}, {trust: 49, loyalty: 49, tension: 12}), 'Trust and loyalty fell · tension rose');
  assert.equal(standingChange({reputation: 50}, {reputation: 51}), 'Reputation rose');
  assert.equal(standingChange({trust: 50}, {trust: 50}), '');
  assert.equal(standingChange(undefined, undefined), '');
});

test('the stage runs in the engine and the card reads live figures', () => {
  const engine = readFileSync('lib/world-engine.mjs', 'utf8');
  assert.ok(engine.includes("runStage(w,'chairman-standing'"));
  const world = readFileSync('backend/src/world.mjs', 'utf8');
  assert.ok(world.includes('chairman_last_contact_at') && world.includes('standing_changes') && world.includes('character_drive_state'));
  const card = readFileSync('frontend/src/apps/contacts/ContactView.jsx', 'utf8');
  assert.ok(card.includes('c.chairman_last_contact_at') && !card.includes('c.last_contact_at'));
  assert.ok(readFileSync('lib/migrate.mjs', 'utf8').includes('relationship_outcomes ADD COLUMN IF NOT EXISTS occurred_at'));
});

test('each source is counted once: replies and voicemail notes are not "ignored" messages', () => {
  const src = readFileSync('lib/chairman-standing.mjs', 'utf8');
  assert.ok(src.includes('m.source_invite_id IS NULL AND m.source_call_id IS NULL'));
  assert.ok(src.includes("o.created_at BETWEEN m.created_at-interval '24 hours'"));
  assert.ok(src.includes('FOR UPDATE'));
});

test('missed calls are not held against the Chairman while calls are unreliable; declined calls still are', async () => {
  const {MISSED_CALLS_COUNT} = await import('../lib/call-reliability.mjs');
  assert.equal(MISSED_CALLS_COUNT, false);
  const standing = readFileSync('lib/chairman-standing.mjs', 'utf8');
  assert.ok(standing.includes("(i.status='declined' OR (i.status='missed' AND $6::boolean))"));
  assert.ok(standing.includes('EVENTS_PER_PASS, MISSED_CALLS_COUNT]'));
  const drives = readFileSync('lib/character-drives.mjs', 'utf8');
  assert.ok(drives.includes("(i.status='declined' OR (i.status='missed' AND $3::boolean))"));
  assert.ok(drives.includes('[userId, world.id, MISSED_CALLS_COUNT]'));
});

test('moods are recounted at night too; only acting on them waits for daytime', () => {
  const drives = readFileSync('lib/character-drives.mjs', 'utf8');
  assert.ok(!drives.includes('if (isWorldNight({timezone: world.timezone, settings})) return 0;'));
  assert.ok(drives.indexOf('await saveDrives(') < drives.indexOf('if (night) continue;'));
  assert.ok(drives.indexOf('if (night) continue;') < drives.indexOf('chooseAction({drives'));
});

test('a generic relationship label follows the real dealings; specific roles stay', async () => {
  const {relationshipLabel} = await import('../frontend/src/ui/format.js');
  const base = {relationship: 'New professional contact', trust: 50, tension: 10};
  assert.equal(relationshipLabel({...base, dealings: 0}), 'New professional contact');
  assert.equal(relationshipLabel({...base, dealings: 1}), 'Professional contact');
  assert.equal(relationshipLabel({...base, dealings: 6, trust: 75}), 'Trusted contact');
  assert.equal(relationshipLabel({...base, dealings: 6, trust: 60}), 'Professional contact');
  assert.equal(relationshipLabel({...base, relationship: 'external stakeholder', tension: 65, dealings: 0}), 'Strained relationship');
  assert.equal(relationshipLabel({relationship: 'executive', tension: 90, dealings: 0}), 'executive');
  assert.equal(relationshipLabel({}), 'New contact');
});
