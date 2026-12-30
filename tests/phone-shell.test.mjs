import test from 'node:test';
import assert from 'node:assert/strict';
import {
  appBadges, nextAgendaItem, weatherSummary, wealthSummary, phoneNotifications,
  rememberRecentApp, shortAge, recentAppSummary, recentAppSummaries, agendaTimeLabel, clockLabel, shortPersonLabel, HOME_APPS, DOCK_APPS, MAX_RECENT_APPS
} from '../frontend/src/shell/home-data.js';

const NOW = Date.parse('2026-12-18T21:47:00Z');
const minutesAgo = n => new Date(NOW - n * 60_000).toISOString();
const minutesAhead = n => new Date(NOW + n * 60_000).toISOString();

test('badges count only things that still need the Chairman', () => {
  const world = {
    messages: [
      {channel: 'email', direction: 'incoming', read_at: null},
      {channel: 'email', direction: 'incoming', read_at: minutesAgo(5)},
      {channel: 'email', direction: 'outgoing', read_at: null},
      {channel: 'sms', direction: 'incoming', read_at: null}
    ],
    actionRequests: [{status: 'pending'}, {status: 'executed'}, {status: 'pending'}]
  };
  assert.deepEqual(appBadges(world, [{id: 'a'}]), {phone: 1, mail: 1, approvals: 2});
});

test('apps with nothing waiting get no badge at all', () => {
  assert.deepEqual(appBadges({}, []), {});
  assert.deepEqual(appBadges({messages: null, actionRequests: undefined}), {});
});

test('the next agenda item is the soonest future appointment or scheduled meeting', () => {
  const world = {
    calendarEvents: [
      {id: 'past', title: 'Breakfast', starts_at: minutesAgo(30), status: 'confirmed'},
      {id: 'cancelled', title: 'Golf', starts_at: minutesAhead(10), status: 'cancelled'},
      {id: 'dinner', title: 'Dinner with Sofia', starts_at: minutesAhead(120), status: 'confirmed'}
    ],
    meetings: [
      {id: 'board', title: 'Northgate board call', start_at: minutesAhead(60), status: 'scheduled'},
      {id: 'done', title: 'Old review', start_at: minutesAhead(5), status: 'concluded'}
    ]
  };
  const next = nextAgendaItem(world, NOW);
  assert.equal(next.id, 'board');
  assert.equal(next.kind, 'meeting');
  assert.equal(nextAgendaItem({}, NOW), null);
  assert.equal(nextAgendaItem({calendarEvents: [{id: 'x', starts_at: 'not a date'}]}, NOW), null);
});

test('weather is only shown when a real temperature signal exists', () => {
  assert.equal(weatherSummary({}), null);
  assert.equal(weatherSummary({realWorldSignals: [{signal_key: 'weather:temperature_c', value: 'n/a'}]}), null);
  const weather = weatherSummary({
    world: {region: 'Lagos'},
    realWorldSignals: [
      {signal_key: 'weather:temperature_c', value: '26.6'},
      {signal_key: 'weather:code', label: 'Weather in Lagos: Clear'}
    ]
  });
  assert.deepEqual(weather, {temperature: 27, condition: 'Clear', place: 'Lagos'});
});

test('wealth sums company cash and keeps an unknown net worth unknown', () => {
  assert.deepEqual(wealthSummary({companies: [{cash: '100'}, {cash: 50}, {cash: null}]}), {netWorth: null, companyCash: 150, companyStakes: 0});
  assert.equal(wealthSummary({personalNetWorth: '2500'}).netWorth, 2500);
});

test('incoming call invitations become phone notifications named after the caller', () => {
  const notifications = phoneNotifications(
    {contacts: [{id: 'c1', name: 'Amara Okafor'}]},
    [{id: 'i1', contact_id: 'c1', subject: 'Incoming call', preview: 'About Kano', due_at: minutesAgo(2)}, {id: 'i2', contact_id: 'gone'}]
  );
  assert.equal(notifications.length, 2);
  assert.deepEqual(notifications[0], {id: 'invite-i1', app: 'phone', title: 'Amara Okafor', body: 'Incoming call · About Kano', at: minutesAgo(2), target: {page: 'phone'}});
  assert.equal(notifications[1].title, 'Incoming call');
});

test('recent apps move to the front, never repeat and stay within the limit', () => {
  let recents = [];
  for (const id of ['mail', 'finance', 'mail', 'home', '', 'news', 'board', 'travel', 'security', 'family']) recents = rememberRecentApp(recents, id);
  assert.equal(recents[0], 'family');
  assert.equal(new Set(recents).size, recents.length);
  assert.equal(recents.length, MAX_RECENT_APPS);
  assert.ok(!recents.includes('home'));
});

test('notification ages read like a phone', () => {
  assert.equal(shortAge(minutesAgo(0), NOW), 'now');
  assert.equal(shortAge(minutesAgo(5), NOW), '5m');
  assert.equal(shortAge(minutesAgo(125), NOW), '2h');
  assert.equal(shortAge(minutesAgo(60 * 24 * 3), NOW), '3d');
  assert.equal(shortAge(minutesAhead(5), NOW), 'now');
  assert.equal(shortAge(null, NOW), '');
});

test('recent-app cards describe what is waiting', () => {
  const world = {messages: [
    {channel: 'sms', direction: 'incoming', body: 'Older', created_at: minutesAgo(10)},
    {channel: 'sms', direction: 'incoming', body: 'Newest', created_at: minutesAgo(1)}
  ]};
  assert.equal(recentAppSummary('messages', world), 'Newest');
  assert.equal(recentAppSummary('mail', world), 'No unread mail');
  assert.equal(recentAppSummary('approvals', {actionRequests: [{status: 'pending'}]}), '1 waiting for your decision');
  assert.equal(recentAppSummary('news', world), '');
});

test('recent-app summaries are built once for every card, leaving out apps with nothing to say', () => {
  const world = {messages: [
    {channel: 'sms', direction: 'incoming', body: 'Undated'},
    {channel: 'sms', direction: 'incoming', body: 'Latest', created_at: minutesAgo(2)},
    {channel: 'email', direction: 'incoming', body: 'Mail body', created_at: minutesAgo(1)}
  ]};
  const summaries = recentAppSummaries(world, [{id: 'i1'}]);
  assert.equal(summaries.messages, 'Latest');
  assert.equal(summaries.mail, '1 unread');
  assert.equal(summaries.phone, 'Incoming call waiting');
  assert.equal('news' in summaries, false);
  assert.deepEqual(recentAppSummaries(), {mail: 'No unread mail', approvals: 'Nothing waiting'});
});

test('home screen and dock never show the same app twice', () => {
  const all = [...HOME_APPS, ...DOCK_APPS];
  assert.equal(new Set(all).size, all.length);
});

test('agenda times say today or tomorrow on a 24-hour clock', () => {
  const base = new Date(2026, 11, 18, 21, 47).getTime(); // local time, so the test holds in any zone
  assert.equal(agendaTimeLabel(new Date(2026, 11, 18, 23, 5).toISOString(), base, 'en-GB'), 'Today 23:05');
  assert.equal(agendaTimeLabel(new Date(2026, 11, 19, 10, 0).toISOString(), base, 'en-GB'), 'Tomorrow 10:00');
  assert.equal(agendaTimeLabel(new Date(2026, 11, 22, 9, 30).toISOString(), base, 'en-GB'), '22 Dec 09:30');
  assert.equal(agendaTimeLabel(null, base), '');
});

test('net worth is the Chairman’s stake in his companies plus personal wealth', () => {
  const companies = [{cash: 10, valuation: '1000', ownership_percentage: '100'}, {cash: 5, valuation: 400, ownership_percentage: 25}];
  assert.deepEqual(wealthSummary({companies}), {netWorth: 1100, companyCash: 15, companyStakes: 1100});
  assert.equal(wealthSummary({companies, personalNetWorth: '-100'}).netWorth, 1000);
  assert.equal(wealthSummary({companies: [{cash: 1, valuation: 'x'}]}).netWorth, null);
});

test('calls his people booked with him appear on the calendar and home widget', async () => {
  const {upcomingCalls, waitingMeetingRequests} = await import('../frontend/src/shell/home-data.js');
  const world = {
    contacts: [{id: 'c1', name: 'Daniel Mercer'}],
    invites: [
      {id: 'later', contact_id: 'c1', status: 'pending', due_at: new Date(NOW + 3600e3).toISOString(), subject: 'Helix'},
      {id: 'ringing', contact_id: 'c1', status: 'pending', due_at: new Date(NOW - 60e3).toISOString()},
      {id: 'done', contact_id: 'c1', status: 'answered', due_at: new Date(NOW + 3600e3).toISOString()}
    ],
    meetingProposals: [{status: 'awaiting-chairman'}, {status: 'needs-chairman'}, {status: 'scheduled'}]
  };
  assert.deepEqual(upcomingCalls(world, NOW).map(c => [c.id, c.title]), [['later', 'Call · Daniel Mercer']]);
  assert.equal(nextAgendaItem(world, NOW).kind, 'call');
  assert.equal(waitingMeetingRequests(world), 2);
});

test('clockLabel follows the locale clock and can drop AM/PM', () => {
  const afternoon = new Date(2026, 11, 29, 15, 7);
  assert.equal(clockLabel(afternoon, 'en-GB'), '15:07');
  // ICU may put a narrow no-break space before PM, so match any space there.
  assert.match(clockLabel(afternoon, 'en-US'), /^3:07\sPM$/);
  assert.equal(clockLabel(afternoon, 'en-US', {withPeriod: false}), '3:07');
  // A locale that writes the day period first still leaves a clean time.
  assert.equal(clockLabel(afternoon, 'ko-KR', {withPeriod: false}), '3:07');
  assert.equal(clockLabel(new Date(2026, 11, 29, 9, 30), 'en-GB'), '09:30');
});

test('shortPersonLabel gives the first name and skips a leading title', () => {
  assert.equal(shortPersonLabel('Amara Okafor'), 'Amara');
  assert.equal(shortPersonLabel('Dr. Amara Okafor'), 'Amara');
  assert.equal(shortPersonLabel('  Tolu  '), 'Tolu');
  assert.equal(shortPersonLabel(''), '');
  assert.equal(shortPersonLabel(null), '');
  assert.equal(shortPersonLabel('Dr.'), 'Dr.');
});
