// The dates people in the world know and act on: public holidays, observances like New
// Year's Eve, and the group's own business dates (payroll, month, quarter and year end,
// its founding anniversary).
//
// Worked out in code, never a yearly list to keep up: fixed dates, Easter by the standard
// (Gregorian computus) algorithm, and Islamic holidays from Node's built-in Umm al-Qura
// calendar. Nigeria declares Eid dates by moon sighting, so a real declaration can differ
// by a day from the calculated one. NON-STANDARD, flagged: only Nigeria's holidays are
// defined; other countries get the shared observances until theirs are added. Pure.

export const PUBLIC_HOLIDAY = 'public holiday';

/** ISO 3166 code of a country from a region like "Lagos, Nigeria", or null. */
export function countryOf(region) {
  const name = String(region || '').split(',').pop().trim().toLowerCase();
  if (!name) return null;
  const names = new Intl.DisplayNames(['en'], {type: 'region'});
  for (let a = 65; a <= 90; a++) for (let b = 65; b <= 90; b++) {
    const code = String.fromCharCode(a, b);
    try { if (names.of(code)?.toLowerCase() === name) return code; } catch { /* not a region code */ }
  }
  return null;
}

const iso = date => date.toISOString().slice(0, 10);
const utc = (y, m, d) => new Date(Date.UTC(y, m, d));
const addDays = (date, n) => new Date(date.getTime() + n * 86400000);

/** Easter Sunday for a year (Anonymous Gregorian algorithm). */
export function easterSunday(year) {
  const a = year % 19, b = Math.floor(year / 100), c = year % 100, d = Math.floor(b / 4), e = b % 4;
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
  return utc(year, month - 1, day);
}

const ISLAMIC = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura', {day: 'numeric', month: 'numeric', timeZone: 'UTC'});
/** Gregorian dates in a year that fall on an Islamic month and day (none, one or two). */
export function islamicDates(year, month, day) {
  const found = [];
  for (let date = utc(year, 0, 1); date.getUTCFullYear() === year; date = addDays(date, 1)) {
    const parts = Object.fromEntries(ISLAMIC.formatToParts(addDays(date, 0.5)).map(p => [p.type, p.value]));
    if (Number(parts.month) === month && Number(parts.day) === day) found.push(date);
  }
  return found;
}

/** Nigeria's public holidays for a year, as {date: 'YYYY-MM-DD', name}. */
function nigeriaHolidays(year) {
  const easter = easterSunday(year);
  const list = [
    [utc(year, 0, 1), "New Year's Day"], [addDays(easter, -2), 'Good Friday'], [addDays(easter, 1), 'Easter Monday'],
    [utc(year, 4, 1), "Workers' Day"], [utc(year, 5, 12), 'Democracy Day'], [utc(year, 9, 1), 'Independence Day'],
    [utc(year, 11, 25), 'Christmas Day'], [utc(year, 11, 26), 'Boxing Day']
  ];
  // Eid al-Fitr (1 Shawwal) and Eid al-Adha (10 Dhu al-Hijjah) are two-day holidays in Nigeria.
  for (const d of islamicDates(year, 10, 1)) list.push([d, 'Eid al-Fitr'], [addDays(d, 1), 'Eid al-Fitr holiday']);
  for (const d of islamicDates(year, 12, 10)) list.push([d, 'Eid al-Adha'], [addDays(d, 1), 'Eid al-Adha holiday']);
  for (const d of islamicDates(year, 3, 12)) list.push([d, "Eid-el-Maulud (the Prophet's Birthday)"]);
  return list.filter(([d]) => d.getUTCFullYear() === year).map(([d, name]) => ({date: iso(d), name}));
}

const HOLIDAYS = {NG: nigeriaHolidays};
const cache = new Map();

/** Public holidays for a country and year (cached; empty for countries not defined yet). */
export function publicHolidays(country, year) {
  const key = country + ':' + year;
  if (!cache.has(key)) cache.set(key, HOLIDAYS[country] ? HOLIDAYS[country](year) : []);
  return cache.get(key);
}

/** Whether a 'YYYY-MM-DD' day is a public holiday where the world is. */
export function isPublicHoliday(country, day) {
  return publicHolidays(country, Number(day.slice(0, 4))).some(h => h.date === day);
}

/** Whether a 'YYYY-MM-DD' day is a working day: not a weekend, not a public holiday. */
export function isWorkingDay(country, day) {
  const weekday = new Date(day + 'T12:00:00Z').getUTCDay();
  return weekday !== 0 && weekday !== 6 && !isPublicHoliday(country, day);
}

/** The first working day of a month ('YYYY-MM-DD'), when payroll for the month before is paid. */
export function firstWorkingDay(country, year, month) {
  for (let d = 1; d <= 10; d++) {
    const day = iso(utc(year, month - 1, d));
    if (isWorkingDay(country, day)) return day;
  }
  return iso(utc(year, month - 1, 1));
}

/**
 * Everything notable about one day, for the world: public holidays, observances and the
 * group's business dates. Returns short notes, e.g. ["New Year's Day, public holiday", "payroll day"].
 * @param {string} day      'YYYY-MM-DD' (the world's local date)
 * @param {object} world    {region, created_at}
 */
export function dayNotes(day, world = {}) {
  const country = countryOf(world.region);
  const [y, m, d] = day.split('-').map(Number);
  const notes = publicHolidays(country, y).filter(h => h.date === day).map(h => h.name + ', ' + PUBLIC_HOLIDAY);
  if (m === 12 && d === 31) notes.push("New Year's Eve", 'financial year end');
  if (m === 12 && d === 24) notes.push('Christmas Eve');
  // Payroll for the month just ended is paid on the month's first working day (lib/auto-payroll.mjs).
  if (day === firstWorkingDay(country, y, m)) notes.push('payroll day');
  const last = utc(y, m, 0).getUTCDate();
  if (d === last && !(m === 12)) notes.push([3, 6, 9].includes(m) ? 'quarter end' : 'month end');
  if (world.created_at) {
    const founded = new Date(world.created_at);
    if (founded.getUTCMonth() === m - 1 && founded.getUTCDate() === d && founded.getUTCFullYear() < y) {
      const years = y - founded.getUTCFullYear();
      notes.push('group founding anniversary (' + years + (years === 1 ? ' year)' : ' years)'));
    }
  }
  return notes;
}

/** How people treat these dates; joined to every present-moment rule. */
export const IMPORTANT_DATES_RULE =
  'Notes in brackets on the coming days are real: treat them as people do. On a public holiday offices are ' +
  'closed: acknowledge it naturally (a greeting on the day), and do not propose meetings, calls or deadlines on ' +
  'one unless it is urgent. Plan work around the payroll day, month, quarter and year end.';
