// Pure helpers that turn the world payload into what the phone shell shows:
// home screen layout, unread badges, widgets and lock-screen notifications.
// Kept free of React so they can be unit tested in Node (tests/phone-shell.test.mjs).

/** Apps pinned to the first home page, in reading order (4 per row). */
export const HOME_APPS = Object.freeze([
  'calendar', 'mail', 'finance', 'acquisitions',
  'news', 'board', 'employees', 'travel',
  'documents', 'security', 'family', 'approvals'
]);

/** Apps in the dock along the bottom of the home screen. */
export const DOCK_APPS = Object.freeze(['phone', 'messages', 'contacts', 'assistant']);

/** How many recently opened apps the Recent apps screen keeps. */
export const MAX_RECENT_APPS = 6;

const list = value => (Array.isArray(value) ? value : []);
const toTime = value => {
  if (value === null || value === undefined || value === '') return null; // new Date(null) would be 1970
  const time = new Date(value).getTime();
  return Number.isFinite(time) ? time : null;
};

/**
 * Unread or waiting counts per app id. Only counts that mean "this needs you"
 * are shown, so a badge never appears for something already handled.
 */
export function appBadges(world = {}, pendingInvites = []) {
  const unreadMail = list(world.messages)
    .filter(m => m.channel === 'email' && m.direction === 'incoming' && !m.read_at).length;
  const pendingApprovals = list(world.actionRequests).filter(r => r.status === 'pending').length;
  const badges = { phone: list(pendingInvites).length, mail: unreadMail, approvals: pendingApprovals };
  return Object.fromEntries(Object.entries(badges).filter(([, count]) => count > 0));
}

/** Invite kinds that are a call the Chairman is expecting, so they belong on his calendar. */
const SCHEDULED_CALL_STATUSES = new Set(['pending']);

/**
 * Calls the Chairman's people have scheduled with him that have not happened yet,
 * shaped like calendar entries.
 */
export function upcomingCalls(world = {}, now = Date.now()) {
  const people = new Map(list(world.contacts).map(c => [c.id, c]));
  return list(world.invites)
    .filter(i => SCHEDULED_CALL_STATUSES.has(i.status) && (toTime(i.due_at) ?? -Infinity) > now)
    .map(i => {
      const person = people.get(i.contact_id);
      return {
        id: i.id,
        title: 'Call · ' + (person?.name || 'Scheduled call'),
        startsAt: i.due_at,
        kind: 'call',
        record: i
      };
    });
}

/** Meeting requests from his people still waiting for him to pick a time. */
export function waitingMeetingRequests(world = {}) {
  return list(world.meetingProposals).filter(p => ['awaiting-chairman', 'needs-chairman'].includes(p.status)).length;
}

/** How long after its start time an unconcluded board meeting still shows as happening now. */
export const MEETING_OPEN_GRACE_MS = 2 * 60 * 60 * 1000;
const CLOSED_MEETING_STATUSES = new Set(['concluded', 'cancelled']);

/**
 * What the home screen shows next. A board meeting whose time has come but that has not
 * been concluded comes first, marked live: people are waiting in the Boardroom. Otherwise
 * the next appointment, meeting or scheduled call that has not started yet.
 */
export function nextAgendaItem(world = {}, now = Date.now()) {
  const openMeetings = list(world.meetings).filter(m => !CLOSED_MEETING_STATUSES.has(m.status));
  const live = openMeetings
    .filter(m => { const t = toTime(m.start_at); return t !== null && t <= now && now - t < MEETING_OPEN_GRACE_MS; })
    .sort((a, b) => toTime(a.start_at) - toTime(b.start_at))[0];
  if (live) return { id: live.id, title: live.title, startsAt: live.start_at, kind: 'meeting', live: true, record: live };
  const appointments = list(world.calendarEvents)
    .filter(e => e.status !== 'cancelled')
    .map(e => ({ id: e.id, title: e.title, startsAt: e.starts_at, kind: 'appointment', record: e }));
  const meetings = openMeetings
    .map(m => ({ id: m.id, title: m.title, startsAt: m.start_at, kind: 'meeting', record: m }));
  return [...appointments, ...meetings, ...upcomingCalls(world, now)]
    .filter(item => (toTime(item.startsAt) ?? -Infinity) > now)
    .sort((a, b) => toTime(a.startsAt) - toTime(b.startsAt))[0] || null;
}

/** Weather from the live real-world signals, or null when none was recorded. */
export function weatherSummary(world = {}) {
  const signal = key => list(world.realWorldSignals).find(s => s.signal_key === key);
  const temperature = signal('weather:temperature_c');
  if (!temperature || !Number.isFinite(Number(temperature.value))) return null;
  const condition = signal('weather:code')?.label?.replace(/^Weather in .*?: /, '') || '';
  return { temperature: Math.round(Number(temperature.value)), condition, place: world.world?.region || '' };
}

/**
 * Figures for the wealth widget. Net worth is what the Chairman owns: his personal
 * net worth plus his share of each company's valuation. Cash is what the companies hold.
 */
export function wealthSummary(world = {}) {
  const companies = list(world.companies);
  const companyCash = companies.reduce((sum, c) => sum + (Number(c.cash) || 0), 0);
  const equity = companies.reduce((sum, c) => {
    const value = Number(c.valuation), stake = Number(c.ownership_percentage ?? 100);
    return Number.isFinite(value) && Number.isFinite(stake) ? sum + (value * stake) / 100 : sum;
  }, 0);
  const personal = Number(world.personalNetWorth);
  const hasPersonal = world.personalNetWorth !== undefined && world.personalNetWorth !== null && Number.isFinite(personal);
  // Unknown only when there is neither a personal figure nor any company stake.
  const netWorth = hasPersonal || equity > 0 ? (hasPersonal ? personal : 0) + equity : null;
  // companyStakes: the Chairman's share of company valuations, shown beside personal wealth in Family Office.
  return { netWorth, companyCash, companyStakes: equity };
}

/** Unread messages older than this drop off the lock screen (they stay in Messages). */
const NOTIFICATION_WINDOW_MS = 24 * 60 * 60 * 1000;
/** Most notifications the lock screen and shade list at once. */
const MAX_NOTIFICATIONS = 12;

/** "Incoming call · About Kano": what the call is about, never "Incoming call" twice. */
export function callLine(invite) {
  const about = [invite?.preview, invite?.subject]
    .map(v => String(v || '').replace(/\s+/g, ' ').trim())
    .find(v => v && v.toLowerCase() !== 'incoming call');
  return 'Incoming call' + (about ? ' · ' + about : '');
}

/** One unread message or email as a phone shows it: sender on top, their words or subject below. */
function messageNotification(message, contact) {
  const email = message.channel === 'email';
  const voicemail = message.channel === 'voicemail';
  const words = String((email ? message.subject : message.body) || '').replace(/\s+/g, ' ').trim();
  return {
    id: 'message-' + message.id,
    app: email ? 'mail' : 'messages',
    title: contact?.name || 'Unknown sender',
    body: (voicemail ? 'Voicemail: ' : '') + (words || (email ? 'New email' : 'New message')),
    at: message.created_at || null,
    // A text opens that conversation, as on a phone; mail opens the inbox.
    target: !email && contact ? { page: 'conversation', detail: contact } : { page: email ? 'mail' : 'messages' }
  };
}

/**
 * Notifications shown on the lock screen and in the pull-down shade, newest first:
 * incoming calls, then unread messages and emails from the last day, one per person
 * per app (their latest), like a normal phone groups a conversation.
 */
export function phoneNotifications(world = {}, pendingInvites = [], now = Date.now()) {
  const contacts = new Map(list(world.contacts).map(c => [c.id, c]));
  const calls = list(pendingInvites).map(invite => {
    const contact = contacts.get(invite.contact_id);
    return {
      id: 'invite-' + invite.id,
      app: 'phone',
      title: contact?.name || invite.subject || 'Incoming call',
      body: callLine(invite),
      at: invite.due_at || invite.created_at || null,
      target: { page: 'phone' }
    };
  });
  const latest = new Map();
  for (const m of list(world.messages)) {
    if (m.direction !== 'incoming' || m.read_at) continue;
    const at = toTime(m.created_at);
    if (at === null || now - at > NOTIFICATION_WINDOW_MS) continue;
    const key = (m.channel === 'email' ? 'mail:' : 'messages:') + m.contact_id;
    if (!latest.has(key) || toTime(latest.get(key).created_at) < at) latest.set(key, m);
  }
  const messages = [...latest.values()]
    .map(m => messageNotification(m, contacts.get(m.contact_id)));
  // Text from a person and news updates sit together, newest first, like a phone.
  const rest = [...messages, ...updateNotifications(world, now)].sort((a, b) => (toTime(b.at) ?? 0) - (toTime(a.at) ?? 0));
  return [...calls, ...rest].slice(0, MAX_NOTIFICATIONS);
}

/**
 * Updates kept off the Chairman's real phone (news, market indicators): the latest of
 * each kind from the last few hours, shown only in the virtual phone's shade. Kinds
 * match IN_APP_ONLY_KINDS in lib/event-notifications.mjs.
 */
const UPDATE_APPS = Object.freeze({ 'news-digest': 'news', 'real-world-signals-updated': 'intelligence' });
const UPDATE_WINDOW_MS = 12 * 60 * 60 * 1000;
function updateNotifications(world, now) {
  const newest = new Map();
  for (const e of list(world.events)) {
    if (!UPDATE_APPS[e.kind]) continue;
    const at = toTime(e.created_at);
    if (at === null || now - at > UPDATE_WINDOW_MS) continue;
    if (!newest.has(e.kind) || toTime(newest.get(e.kind).created_at) < at) newest.set(e.kind, e);
  }
  return [...newest.values()].map(e => ({
    id: 'event-' + e.id,
    app: UPDATE_APPS[e.kind],
    title: String(e.title || '').trim() || 'Update',
    body: String(e.body || '').replace(/\s+/g, ' ').trim(),
    at: e.created_at,
    target: { page: UPDATE_APPS[e.kind] }
  }));
}

/** Moves an app to the front of the recent-apps list without duplicates. */
export function rememberRecentApp(recents, appId, limit = MAX_RECENT_APPS) {
  if (!appId || appId === 'home') return recents;
  return [appId, ...recents.filter(id => id !== appId)].slice(0, limit);
}

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

/** Short notification age like a phone shows it: "now", "5m", "2h", "3d". */
export function shortAge(at, now = Date.now()) {
  const time = toTime(at);
  if (time === null) return '';
  const age = Math.max(0, now - time);
  if (age < MINUTE_MS) return 'now';
  if (age < HOUR_MS) return Math.floor(age / MINUTE_MS) + 'm';
  if (age < DAY_MS) return Math.floor(age / HOUR_MS) + 'h';
  return Math.floor(age / DAY_MS) + 'd';
}

/**
 * One line per app describing its current state, for the Recent apps cards.
 * Works through the world once for all cards (the card list calls it per render,
 * not per card). Apps with nothing specific to say are absent from the result.
 */
export function recentAppSummaries(world = {}, pendingInvites = []) {
  // Newest incoming text: a single pass, no sort over the whole message history.
  let newestText = null, newestAt = -Infinity;
  for (const m of list(world.messages)) {
    if (m.direction !== 'incoming' || m.channel === 'email') continue;
    const at = toTime(m.created_at) ?? 0;
    if (at > newestAt) { newestAt = at; newestText = m; }
  }
  const badges = appBadges(world, pendingInvites);
  const unread = badges.mail || 0, pending = badges.approvals || 0;
  const summaries = {
    messages: newestText?.body || '',
    mail: unread ? `${unread} unread` : 'No unread mail',
    approvals: pending ? `${pending} waiting for your decision` : 'Nothing waiting',
    phone: list(pendingInvites).length ? 'Incoming call waiting' : ''
  };
  return Object.fromEntries(Object.entries(summaries).filter(([, text]) => text));
}

/** One app's Recent apps line; '' when there is nothing specific to say. */
export function recentAppSummary(appId, world = {}, pendingInvites = []) {
  return recentAppSummaries(world, pendingInvites)[appId] || '';
}

/**
 * A person's name as short as a home-screen label allows: the first name, skipping
 * a leading title such as "Dr." ("Dr. Amara Okafor" gives "Amara"). Phones label a
 * contact's shortcut this way, because a full name is cut off under the icon.
 * Returns '' when there is no name, so the caller can fall back to the app's name.
 */
export function shortPersonLabel(fullName) {
  const words = String(fullName || '').trim().split(/\s+/).filter(Boolean);
  const first = words.find(word => !word.endsWith('.'));
  return first || words[0] || '';
}

/** True when the locale writes times on a 24-hour clock (14:00 rather than 2:00 PM). */
function usesTwentyFourHourClock(locale) {
  const {hourCycle} = new Intl.DateTimeFormat(locale, {hour: 'numeric'}).resolvedOptions();
  return hourCycle === 'h23' || hourCycle === 'h24';
}

/**
 * A time of day the way the phone's own clock writes it in this locale: "14:05" on
 * a 24-hour clock, "2:05 PM" on a 12-hour one. A web page can't read the phone's
 * 24-hour setting, so the locale is the closest signal (the browser follows it).
 * `withPeriod: false` drops AM/PM, as a phone's big home and lock clocks do.
 */
export function clockLabel(date, locale = undefined, {withPeriod = true} = {}) {
  const twentyFour = usesTwentyFourHourClock(locale);
  const parts = new Intl.DateTimeFormat(locale, {hour: twentyFour ? '2-digit' : 'numeric', minute: '2-digit'})
    .formatToParts(date);
  const kept = withPeriod ? parts : parts.filter(part => part.type !== 'dayPeriod');
  return kept.map(part => part.value).join('').trim();
}

/**
 * When an agenda item starts, phone style: "Today 14:00", "Tomorrow 10:00" or "22 Dec 10:00"
 * ("Today 2:00 PM" where the locale uses a 12-hour clock).
 */
export function agendaTimeLabel(startsAt, now = Date.now(), locale = undefined) {
  const time = toTime(startsAt);
  if (time === null) return '';
  const start = new Date(time), today = new Date(now);
  const clock = clockLabel(start, locale);
  const dayStart = date => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const days = Math.round((dayStart(start) - dayStart(today)) / DAY_MS);
  if (days === 0) return 'Today ' + clock;
  if (days === 1) return 'Tomorrow ' + clock;
  return start.toLocaleDateString(locale, {day: 'numeric', month: 'short'}) + ' ' + clock;
}
