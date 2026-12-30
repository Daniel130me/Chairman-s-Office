import test from 'node:test';
import assert from 'node:assert/strict';
import {notificationForEvent,pushEventKinds} from '../lib/event-notifications.mjs';
import {pushNotification, clipText, PUSH_BODY_MAX} from '../lib/event-notifications.mjs';
import {invitationPush} from '../lib/push-rules.mjs';
import {phoneNotifications, callLine} from '../frontend/src/shell/home-data.js';
import {missedCallNotice} from '../lib/missed-call-messages.mjs';
test('important in-world developments have privacy-safe push notifications',()=>{
 for(const kind of ['colleague-message','news-digest','missed-call-message','approval-requested','investigation-opened','competitor-move','task-completed','travel-booking-confirmed','contract-suspended','contract-suspension-expired','contract-suspension-lifted','real-world-signals-updated'])assert.ok(notificationForEvent(kind));
 assert.equal(notificationForEvent('financial-transaction'),null);
});
test('notification text does not expose confidential event details',()=>{
 const item=notificationForEvent('investigation-opened');
 assert.equal(item.title,'Security or compliance alert');
 assert.equal(item.body,'A new investigation needs your attention.');
 assert.ok(pushEventKinds.includes('approval-requested'));
});

test('push notification targets open the relevant phone application',()=>{
 assert.equal(notificationForEvent('news-digest').target,'news');
 assert.equal(notificationForEvent('missed-call-message').target,'messages');
 assert.equal(notificationForEvent('approval-requested').target,'approvals');
 assert.equal(notificationForEvent('real-world-signals-updated').target,'intelligence');
 assert.equal(notificationForEvent('contract-suspension-expired').target,'operations');
});


test('a message notification is the person and their words, like a normal phone', () => {
  const n = pushNotification({kind: 'executive-message-received', title: 'Message from Nadia Mensah', body: 'Yes, payroll was paid in full.', contact_name: 'Nadia Mensah'});
  assert.deepEqual(n, {title: 'Nadia Mensah', body: 'Yes, payroll was paid in full.', target: 'messages'});
  // "Name: words" under that name loses the repeated name.
  assert.equal(pushNotification({kind: 'stakeholder-contact', title: 'review prep', body: 'Victor Sloane: Sure, 10am works.', contact_name: 'Victor Sloane'}).body, 'Sure, 10am works.');
});

test('mail shows the sender and the subject; other updates show their own title and details', () => {
  assert.deepEqual(pushNotification({kind: 'mail-received', title: 'New mail · Grace Okafor', body: 'Performance review · Rafael Chen'}),
    {title: 'Grace Okafor', body: 'Performance review · Rafael Chen', target: 'mail'});
  assert.deepEqual(pushNotification({kind: 'payroll-paid', title: 'Payroll completed · 2026-11', body: '9 employees · USD 25555.55'}),
    {title: 'Payroll completed · 2026-11', body: '9 employees · USD 25555.55', target: 'employees'});
});

test('an update without details falls back to its kind, and unknown kinds never notify', () => {
  const n = pushNotification({kind: 'payroll-paid', title: '', body: null});
  assert.equal(n.title, 'Payroll completed');
  assert.ok(n.body.length > 0);
  assert.equal(pushNotification({kind: 'private-colleague-chat', title: 'x', body: 'y'}), null);
});

test('long text is cut at a word with an ellipsis, and markdown and line breaks are removed', () => {
  const long = pushNotification({kind: 'executive-message-received', body: '**Update:** ' + 'word '.repeat(80), contact_name: 'Amara Okafor'});
  assert.ok(long.body.length <= PUSH_BODY_MAX && long.body.endsWith('…') && !long.body.includes('*'));
  assert.equal(clipText('line one\n\nline two', 50), 'line one line two');
});

test('a call notification names the caller and what the call is about', () => {
  const due = new Date(Date.now() - 1000).toISOString();
  const push = invitationPush({id: 'i1', status: 'pending', kind: 'morning', due_at: due, contact_name: 'Amara Okafor', subject: 'Incoming call', preview: 'Morning briefing'});
  assert.equal(push.payload.title, 'Amara Okafor');
  assert.equal(push.payload.body, 'Incoming call · Morning briefing');
  const bare = invitationPush({id: 'i2', status: 'pending', kind: 'morning', due_at: due});
  assert.equal(bare.payload.title, 'Incoming call');
  assert.equal(callLine({subject: 'Incoming call'}), 'Incoming call');
});

test('missed-call notices carry the words left, marked when they are a voicemail', () => {
  assert.equal(missedCallNotice('Call me back about Kano.', true), 'Voicemail: Call me back about Kano.');
  assert.equal(missedCallNotice('  ', false), 'Left you a message after the missed call.');
});

test('the lock screen lists unread messages and emails, one per person, newest first', () => {
  const now = Date.parse('2026-12-30T10:00:00Z');
  const at = m => new Date(now - m * 60000).toISOString();
  const world = {
    contacts: [{id: 'a', name: 'Amara Okafor'}, {id: 'd', name: 'Daniel Mercer'}],
    messages: [
      {id: 1, contact_id: 'a', direction: 'incoming', channel: 'chat', body: 'Older', created_at: at(30)},
      {id: 2, contact_id: 'a', direction: 'incoming', channel: 'chat', body: 'The board is ready.', created_at: at(5)},
      {id: 3, contact_id: 'd', direction: 'incoming', channel: 'email', subject: 'Cash position', created_at: at(10)},
      {id: 4, contact_id: 'd', direction: 'incoming', channel: 'chat', body: 'Read already', created_at: at(2), read_at: at(1)},
      {id: 5, contact_id: 'd', direction: 'outgoing', channel: 'chat', body: 'Mine', created_at: at(1)},
      {id: 6, contact_id: 'd', direction: 'incoming', channel: 'chat', body: 'Too old', created_at: at(60 * 30)}
    ]
  };
  const list = phoneNotifications(world, [], now);
  assert.deepEqual(list.map(n => [n.title, n.body, n.app]), [
    ['Amara Okafor', 'The board is ready.', 'messages'],
    ['Daniel Mercer', 'Cash position', 'mail']
  ]);
  assert.equal(list[0].target.page, 'conversation');
  assert.equal(list[0].target.detail.id, 'a');
});

test('a finished task names who finished what; a contract keeps its own name', () => {
  assert.deepEqual(pushNotification({kind: 'task-completed', title: 'Payroll report · 2026-11', body: 'An evidence-backed report was filed in Documents.', contact_name: 'Daniel Mercer'}),
    {title: 'Daniel Mercer', body: 'Finished: Payroll report · 2026-11', target: 'activity'});
  assert.equal(pushNotification({kind: 'contract-drafted', title: 'Facilities Audit', body: 'Northstar accepted in principle.', contact_name: 'Nadia Mensah'}).title, 'Facilities Audit');
});

test('news and market updates stay off the real phone but show in the virtual phone shade', async () => {
  const {pushEventKinds, IN_APP_ONLY_KINDS} = await import('../lib/event-notifications.mjs');
  for (const kind of IN_APP_ONLY_KINDS) assert.ok(!pushEventKinds.includes(kind), kind);
  assert.ok(pushEventKinds.includes('executive-message-received'));
  const now = Date.parse('2026-12-30T10:00:00Z');
  const at = m => new Date(now - m * 60000).toISOString();
  const list = phoneNotifications({events: [
    {id: 1, kind: 'news-digest', title: 'Older news', created_at: at(90)},
    {id: 2, kind: 'news-digest', title: 'External business news updated', body: '9 new reports', created_at: at(20)},
    {id: 3, kind: 'real-world-signals-updated', title: 'External indicators updated', created_at: at(40)},
    {id: 4, kind: 'news-digest', title: 'Stale', created_at: at(60 * 20)},
    {id: 5, kind: 'payroll-paid', title: 'Not an in-app update', created_at: at(5)}
  ]}, [], now);
  assert.deepEqual(list.map(n => [n.app, n.title]), [['news', 'External business news updated'], ['intelligence', 'External indicators updated']]);
});
