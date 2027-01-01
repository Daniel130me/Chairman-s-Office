import test from 'node:test';
import assert from 'node:assert/strict';
import {humanizeCharacterText, keepInWorld, greetedSomeoneElse} from '../lib/human-voice.mjs';

// Seen on the live phone on 1 Jan 2027: each of these reached the Chairman as written.
test('deals are never called simulated or fictional', () => {
  assert.equal(keepInWorld('a nonbinding, simulated engagement worth USD 66,780.82'), 'a nonbinding engagement worth USD 66,780.82');
  assert.equal(keepInWorld('the arrangement remains a simulation until formalized'), 'the arrangement remains a draft until formalized');
  assert.doesNotMatch(keepInWorld('This fictional supplier sent a simulated offer.'), /fictional|simulat/i);
});

test('made-up web links are removed', () => {
  assert.equal(humanizeCharacterText('Ruth sent the link (https://meet.wata.org/node71-compliance). See you there.'), 'Ruth sent the link. See you there.');
  assert.doesNotMatch(humanizeCharacterText('Details at www.example.com today.'), /www\./);
});

test('a reply does not open by reciting the date', () => {
  assert.equal(humanizeCharacterText('Today is Thursday 31 December 2026. Nothing is booked for next week.'), 'Nothing is booked for next week.');
  // A date in the middle of a sentence is real content and stays.
  assert.match(humanizeCharacterText('The review is on Tuesday 5 January 2027 at 10:00.'), /Tuesday 5 January 2027/);
});

test('a message greeting someone else is recognised as misaddressed', () => {
  const people = [{name: 'Adewale Okeke'}, {name: 'Amara Okafor'}];
  assert.equal(greetedSomeoneElse('Hi Adewale, I am still on the 15:00 call.', {readerName: 'Oluwagbenga Kosoko', people})?.name, 'Adewale Okeke');
  assert.equal(greetedSomeoneElse('Hi Oluwagbenga, quick one.', {readerName: 'Oluwagbenga Kosoko', people}), null);
  assert.equal(greetedSomeoneElse('Quick one on the audit.', {readerName: 'Oluwagbenga Kosoko', people}), null);
});
