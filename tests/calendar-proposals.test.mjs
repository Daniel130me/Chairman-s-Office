import test from 'node:test';
import assert from 'node:assert/strict';
import {meetingProposalChoices} from '../frontend/src/calendar-proposals.mjs';
import {parseMeetingTime} from '../lib/calendar-intents.mjs';
const now=new Date('2026-11-28T11:00:00.000Z');
const proposal='Thank you for the confirmation. I’m available next week on **Tuesday 10 am CET** or **Wednesday 2 pm CET**—whichever suits your schedule best.';
test('extracts each offered slot separately despite Markdown and narrow spaces',()=>{
 const choices=meetingProposalChoices(proposal);
 assert.deepEqual(choices.map(choice=>choice.label),['Tuesday · 10 AM CET','Wednesday · 2 PM CET']);
 assert.deepEqual(choices.map(choice=>choice.optionText),['Tuesday 10 AM CET','Wednesday 2 PM CET']);
});
test('selected option resolves against the original next-week context, not the other alternative',()=>{
 const choices=meetingProposalChoices(proposal);
 assert.equal(parseMeetingTime(choices[0].optionText,proposal,'Africa/Lagos',now).startAt,'2026-12-01T09:00:00.000Z');
 assert.equal(parseMeetingTime(choices[1].optionText,proposal,'Africa/Lagos',now).startAt,'2026-12-02T13:00:00.000Z');
});
test('does not turn ordinary times or ambiguous time lists into meeting choices',()=>{
 assert.deepEqual(meetingProposalChoices('I will call at 10am tomorrow.'),[]);
 assert.equal(meetingProposalChoices('Tuesday 10am CET or Wednesday 2pm CET').length,2);
});

// Past requests sit, greyed, on the days they asked about (his Jan 2 steer).
test('a lapsed request is placed on the days it asked about, and only those', async () => {
  const {requestedDays} = await import('../frontend/src/calendar-proposals.mjs');
  // Wednesday 30 December 2026, midday local time: Aisha's "Thursday morning or Friday afternoon".
  const wednesday = new Date(2026, 11, 30, 12, 0);
  assert.deepEqual(requestedDays('I’m free Thursday morning between 9-11am or Friday afternoon after 2pm.', wednesday), ['2026-12-31', '2027-01-01']);
  assert.deepEqual(requestedDays('I’m free for a quick call tomorrow morning.', wednesday), ['2026-12-31']);
  assert.deepEqual(requestedDays('Can we talk this afternoon?', wednesday), ['2026-12-30']);
  // The same weekday as the sending day means a week on.
  assert.deepEqual(requestedDays('Could we meet Wednesday?', wednesday), ['2027-01-06']);
  // Pinned to a date or the next week, or naming no day: not placed on a guessed day.
  assert.deepEqual(requestedDays('How about Tuesday 5 Jan at 10?', wednesday), []);
  assert.deepEqual(requestedDays('Could we meet next Thursday?', wednesday), []);
  assert.deepEqual(requestedDays('Let me know when suits you.', wednesday), []);
  assert.deepEqual(requestedDays('Thursday works', 'not a date'), []);
});

test('the Calendar pages back to past weeks and shows past requests on their days', async () => {
  const {readFileSync} = await import('node:fs');
  const calendar = readFileSync(new URL('../frontend/src/apps/calendar/Calendar.jsx', import.meta.url), 'utf8');
  assert.match(calendar, /aria-label="Previous week"/);
  assert.match(calendar, /aria-label="Next week"/);
  assert.match(calendar, /requestedDays\(proposal\.proposal_text, proposal\.sent_at \|\| proposal\.created_at\)/);
  assert.match(calendar, /Meeting request · \{proposal\.contact_name\}/);
});
