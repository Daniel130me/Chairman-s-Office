import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {CHAIRMAN_MATTERS} from '../lib/chairman-matters.mjs';

test("characters' private threads are never treated as the Chairman's matters", () => {
  assert.equal(CHAIRMAN_MATTERS, 'character_goal_id IS NULL AND NOT agency_managed');
  for (const file of ['lib/desk-context.mjs', 'lib/economy.mjs', 'backend/src/scheduler.mjs', 'lib/world-engine.mjs'])
    assert.ok(readFileSync(file, 'utf8').includes("status='open' AND ${CHAIRMAN_MATTERS}"), file);
});
