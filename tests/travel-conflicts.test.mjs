import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {travelClash} from '../lib/travel-conflicts.mjs';

const london = {title: 'Roadshow', origin: 'Lagos', destination: 'London', trip_type: 'business', depart_at: '2027-01-05T08:00:00Z', return_at: '2027-01-08T18:00:00Z'};
const slot = (s, minutes = 30, inPerson = false) => ({start: s, end: new Date(Date.parse(s) + minutes * 6e4).toISOString(), inPerson});

test('nothing is booked while he is flying out or home', () => {
  assert.equal(travelClash(slot('2027-01-05T07:00:00Z'), [london]), 'your flight for your trip to London');
  assert.equal(travelClash(slot('2027-01-08T19:00:00Z'), [london]), 'your flight home from London');
  assert.equal(travelClash(slot('2027-01-05T11:00:00Z'), [london]), null);   // a call once he has landed
});

test('no in-person Boardroom meeting while he is away; a personal trip stays private', () => {
  assert.equal(travelClash(slot('2027-01-06T10:00:00Z', 45, true), [london]), 'your trip to London (you will be away)');
  assert.equal(travelClash(slot('2027-01-10T10:00:00Z', 45, true), [london]), null);
  const personal = {...london, trip_type: 'personal', destination: 'Accra'};
  assert.equal(travelClash(slot('2027-01-06T10:00:00Z', 45, true), [personal]), 'your personal trip (you will be away)');
});

test('the rule is applied to new bookings, Boardroom meetings and moves', () => {
  assert.ok(readFileSync('lib/calendar-events.mjs', 'utf8').includes('travelClash({start,end},await tripsAround(q,userId,start,end))'));
  assert.ok(readFileSync('backend/src/world.mjs', 'utf8').includes('inPerson:true},await tripsAround(q,user.id'));
  assert.ok(readFileSync('lib/calendar-changes.mjs', 'utf8').includes("inPerson: kind === 'boardroom'"));
});
