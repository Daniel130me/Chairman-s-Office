import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {tripLine} from '../lib/travel-briefing.mjs';

test('staff know where he is going; a personal trip shows only that he is away', () => {
  const business = tripLine({trip_type: 'business', title: 'Investor roadshow', origin: 'Lagos', destination: 'London', depart_at: '2027-01-05T08:00:00Z', return_at: '2027-01-08T18:00:00Z', status: 'booked'}, 'Africa/Lagos');
  assert.match(business, /^Investor roadshow: Lagos to London \(leaving Tuesday 5 January.*back Friday 8 January.*; booked\)$/);
  const personal = tripLine({trip_type: 'personal', title: 'Family', origin: 'Lagos', destination: 'Accra', purpose: 'private', depart_at: '2027-01-05T08:00:00Z', return_at: null, status: 'planning'}, 'Africa/Lagos');
  assert.match(personal, /^Away on a personal trip \(leaving Tuesday 5 January/);
  assert.doesNotMatch(personal, /Accra|Family/);
});

test('only internal contacts are briefed on his travel', () => {
  assert.ok(readFileSync('backend/src/world.mjs', 'utf8').includes("contact.kind==='internal'?travelBriefing(user.id,world.timezone)"));
});
