import test,{mock} from 'node:test';
import assert from 'node:assert/strict';
import {acceptedMeetingSlot} from '../lib/colleague-calls.mjs';
import {isMeetingProposalText,proposalAgenda} from '../lib/calendar-actions.mjs';
const proposal={chairman_preferred_start_at:'2026-12-01T09:00:00.000Z',chairman_preferred_timezone:'Etc/GMT-1',chairman_preferred_timezone_label:'CET',proposal_text:'Omar offered tomorrow morning.'};
// "Tuesday" in these turns is resolved against today's date, so the test runs on a
// fixed clock: Saturday 28 Nov 2026, the week before the Tuesday 1 Dec slot.
// Without it the test starts failing once that Tuesday is in the past.
const FIXTURE_NOW=Date.parse('2026-11-28T12:00:00.000Z');
test('only creates an invitation when the recipient accepts the Chairman-selected slot and the caller confirms it',()=>{
 const turns=[
  {speaker:'caller',body:'The Chairman prefers Tuesday at 10am CET. Can you confirm?'},
  {speaker:'recipient',body:'Tuesday at 10am CET works for me.'},
  {speaker:'caller',body:"Excellent. I'll confirm Tuesday at 10am CET."}
 ];
 mock.timers.enable({apis:['Date'],now:FIXTURE_NOW});
 try{
  assert.equal(acceptedMeetingSlot(turns,'The Chairman selected 2026-12-01T09:00:00.000Z CET.',proposal,'Africa/Lagos')?.startAt,'2026-12-01T09:00:00.000Z');
 }finally{
  mock.timers.reset();
 }
});
test('does not book an alternative time or a slot without Chairman approval',()=>{
 const alternative=[
  {speaker:'recipient',body:'Wednesday at 2pm CET works for me.'},
  {speaker:'caller',body:"I'll confirm Wednesday at 2pm CET."}
 ];
 assert.equal(acceptedMeetingSlot(alternative,'',proposal,'Africa/Lagos'),null);
 assert.equal(acceptedMeetingSlot([{speaker:'recipient',body:'Tuesday at 10am CET works for me.'},{speaker:'caller',body:"I'll confirm Tuesday at 10am CET."}],'',{},'Africa/Lagos'),null);
});
test('recognises Omar-style meeting availability messages as proposals',()=>{
 assert.equal(isMeetingProposalText('I can make time later this afternoon or first thing tomorrow morning. We need to act quickly before those Berlin offers turn into signed contracts. Let me know what works best for your schedule and I’ll make sure my calendar is clear.'),true);
 assert.equal(isMeetingProposalText('The quarterly report is attached for your review.'),false);
});

test('captures actual availability offers but ignores ordinary diary text and meeting requests',()=>{
 const priya='Thank you for the confirmation. I’m available next week on **Tuesday 10 am CET** or **Wednesday 2 pm CET**—whichever suits your schedule best. Please let me know which slot works.';
 const amara='Good morning. Today’s agenda is a 30-minute briefing, followed by a strategy review and a legal update. I’ll keep your calendar tight.';
 const request='Hi Priya, could we schedule a brief call next week?';
 assert.equal(isMeetingProposalText(priya),true);
 assert.equal(isMeetingProposalText(amara),false);
 assert.equal(isMeetingProposalText(request),false);
});
test('derives the meeting subject instead of mistaking date options for the agenda',()=>{
 const priya='Thank you for the confirmation. I’m available next week on **Tuesday 10 am CET** or **Wednesday 2 pm CET**. Looking forward to discussing how Crown Meridian can support Node 71’s growth.';
 assert.equal(proposalAgenda(priya),'Discuss how Crown Meridian can support Node 71’s growth');
 assert.equal(proposalAgenda('I can make time tomorrow morning before the Berlin offers are signed.'),'Urgent discussion about the Berlin offers and the potential talent implications');
});

// Seen live: Samuel's "…to discuss the PulseWave integration, and I'll get it on the
// calendar" showed the agenda "Discuss the PulseWave integration, and I'll get it on the calendar".
test('an agenda stops where the sentence moves on to a next step', () => {
  assert.equal(proposalAgenda('Let me know which slot works for you to discuss the PulseWave integration, and I’ll get it on the calendar.'), 'Discuss the PulseWave integration');
  assert.equal(proposalAgenda('Can we discuss the retention budget so we can close it this week?'), 'Discuss the retention budget');
  // A topic that contains "and" keeps it when no next step follows.
  assert.equal(proposalAgenda('Could we discuss pricing and delivery dates?'), 'Discuss pricing and delivery dates');
  assert.equal(proposalAgenda('I’d like a call about the supplier contract and let me know your times.'), 'the supplier contract');
});
