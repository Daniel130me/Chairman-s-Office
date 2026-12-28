import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeDrives, scoreOptions, chooseAction, jitterFor,
  DRIVE_OPTIONS, ACTION_COOLDOWN_DAYS, SAME_ACTION_COOLDOWN_DAYS, MIN_TENURE_DAYS, JITTER
} from '../lib/character-drives-rules.mjs';
import {agencyPriority} from '../lib/living-agency-rules.mjs';

const now = Date.parse('2026-12-28T12:00:00Z');
const daysAgo = d => new Date(now - d * 86400e3).toISOString();
const content = {tension: 10, loyalty: 75, ambition: 50, missedCalls: 0, rejected: 0, approved: 0, agingTasks: 0, openHandoffs: 0, engagement: 3, salary: 200000, peerMedianSalary: 200000};

test('a well-treated, engaged executive is content and does nothing', () => {
  const drives = computeDrives(content);
  assert.ok(drives.frustration < 10);
  assert.ok(drives.loyalty >= 75);
  assert.equal(chooseAction({drives, contactId: 'c', hiredAt: daysAgo(400), now}), null);
});

test('a chief of staff whose briefings keep being missed gets frustrated enough to say so', () => {
  const drives = computeDrives({...content, tension: 20, missedCalls: 14, engagement: 0});
  assert.ok(drives.frustration >= DRIVE_OPTIONS['raise-concern'].threshold + JITTER, String(drives.frustration));
  assert.ok(drives.causes.some(c => /missed or declined 14 of their calls/.test(c)));
  assert.ok(drives.causes.some(c => /not messaged them or taken their calls/.test(c)));
  const choice = chooseAction({drives, contactId: 'amara', hiredAt: daysAgo(400), now});
  assert.equal(choice.action, 'raise-concern');
});

test('engagement and backing proposals calm people down', () => {
  const ignored = computeDrives({...content, missedCalls: 6, engagement: 0});
  const engaged = computeDrives({...content, missedCalls: 6, engagement: 5, approved: 2});
  assert.ok(engaged.frustration < ignored.frustration);
  assert.ok(engaged.loyalty > ignored.loyalty);
});

test('nobody resigns without warning signs first, and new hires never quit', () => {
  const miserable = computeDrives({...content, tension: 60, loyalty: 30, missedCalls: 6, rejected: 3, agingTasks: 5, engagement: 0});
  const scores = scoreOptions(miserable);
  assert.ok(scores.resign >= DRIVE_OPTIONS.resign.threshold + JITTER, String(scores.resign));
  // No warning signs yet: the strongest permitted step is a concern or a quiet look elsewhere.
  const first = chooseAction({drives: miserable, contactId: 'x', hiredAt: daysAgo(400), now});
  assert.ok(['raise-concern', 'look-elsewhere'].includes(first.action), first.action);
  // After warning signs (and outside the cooldowns), resigning becomes possible.
  const warned = [{action: 'look-elsewhere', at: daysAgo(SAME_ACTION_COOLDOWN_DAYS + 1)}, {action: 'raise-concern', at: daysAgo(SAME_ACTION_COOLDOWN_DAYS + 2)}];
  assert.equal(chooseAction({drives: miserable, contactId: 'x', hiredAt: daysAgo(400), history: warned, now}).action, 'resign');
  assert.notEqual(chooseAction({drives: miserable, contactId: 'x', hiredAt: daysAgo(MIN_TENURE_DAYS - 1), history: warned, now})?.action, 'resign');
});

test('cooldowns stop the same person reacting every few minutes', () => {
  const drives = computeDrives({...content, tension: 20, missedCalls: 14, engagement: 0});
  assert.equal(chooseAction({drives, contactId: 'a', hiredAt: daysAgo(400), history: [{action: 'raise-concern', at: daysAgo(ACTION_COOLDOWN_DAYS - 1)}], now}), null);
  assert.equal(chooseAction({drives, contactId: 'a', hiredAt: daysAgo(400), history: [{action: 'raise-concern', at: daysAgo(ACTION_COOLDOWN_DAYS + 1)}], now}), null, 'same action within its own cooldown');
});

test('only the underpaid or truly ambitious ask for a raise', () => {
  const underpaid = computeDrives({...content, ambition: 80, salary: 150000, peerMedianSalary: 220000});
  assert.equal(underpaid.underpaid, true);
  assert.equal(chooseAction({drives: underpaid, contactId: 'r', hiredAt: daysAgo(400), now})?.action, 'ask-for-raise');
  const fairlyPaid = computeDrives({...content, ambition: 60});
  assert.equal(chooseAction({drives: fairlyPaid, contactId: 'r', hiredAt: daysAgo(400), now}), null);
});

test('variation is small, deterministic per person and day', () => {
  assert.equal(jitterFor('a', now), jitterFor('a', now));
  for (const id of ['a', 'b', 'c', 'd']) assert.ok(Math.abs(jitterFor(id, now)) <= JITTER);
});

test('how people feel about their job outranks routine work but not the Chairman’s orders', () => {
  assert.ok(agencyPriority('personal-pressure') > agencyPriority('colleague-message'));
  assert.ok(agencyPriority('personal-pressure') < agencyPriority('chairman-message'));
});

test('two weeks of silence from the Chairman stings a little, but not enough to act on alone', () => {
  const ignored = computeDrives({...content, engagement: 0});
  assert.ok(ignored.frustration > computeDrives(content).frustration);
  assert.equal(chooseAction({drives: ignored, contactId: 'q', hiredAt: daysAgo(400), now}), null);
});
