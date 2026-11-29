// Pure calendar maths on "YYYY-MM" and "YYYY-MM-DD" strings.
// No Date objects are used for arithmetic: dates are converted to an integer
// day count (days since 1970-01-01 in the proleptic Gregorian calendar) and back.
// This makes results independent of time zones and DST.

export const APP_TIME_ZONE = 'Europe/Vienna';

const MONTH_RE = /^(\d{4})-(\d{2})$/;
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

const pad2 = (n) => String(n).padStart(2, '0');
const pad4 = (n) => String(n).padStart(4, '0');

export function isLeapYear(y) {
  return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
}

export function daysInMonth(y, m) {
  if (m === 2) return isLeapYear(y) ? 29 : 28;
  return [4, 6, 9, 11].includes(m) ? 30 : 31;
}

export function isValidMonth(s) {
  const r = MONTH_RE.exec(s ?? '');
  if (!r) return false;
  const m = Number(r[2]);
  return m >= 1 && m <= 12;
}

export function isValidDate(s) {
  const r = DATE_RE.exec(s ?? '');
  if (!r) return false;
  const y = Number(r[1]);
  const m = Number(r[2]);
  const d = Number(r[3]);
  return m >= 1 && m <= 12 && d >= 1 && d <= daysInMonth(y, m);
}

export function parseMonth(s) {
  if (!isValidMonth(s)) throw new Error(`Invalid month: ${s}`);
  const [y, m] = s.split('-').map(Number);
  return { y, m };
}

export function parseDate(s) {
  if (!isValidDate(s)) throw new Error(`Invalid date: ${s}`);
  const [y, m, d] = s.split('-').map(Number);
  return { y, m, d };
}

export function formatMonth(y, m) {
  return `${pad4(y)}-${pad2(m)}`;
}

export function formatDate(y, m, d) {
  return `${pad4(y)}-${pad2(m)}-${pad2(d)}`;
}

// Howard Hinnant's days_from_civil / civil_from_days.
function daysFromCivil(y, m, d) {
  y -= m <= 2 ? 1 : 0;
  const era = Math.floor(y / 400);
  const yoe = y - era * 400;
  const doy = Math.floor((153 * (m + (m > 2 ? -3 : 9)) + 2) / 5) + d - 1;
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
  return era * 146097 + doe - 719468;
}

function civilFromDays(z) {
  z += 719468;
  const era = Math.floor(z / 146097);
  const doe = z - era * 146097;
  const yoe = Math.floor((doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365);
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
  const mp = Math.floor((5 * doy + 2) / 153);
  const d = doy - Math.floor((153 * mp + 2) / 5) + 1;
  const m = mp + (mp < 10 ? 3 : -9);
  const y = yoe + era * 400 + (m <= 2 ? 1 : 0);
  return { y, m, d };
}

export function toDayNumber(dateStr) {
  const { y, m, d } = parseDate(dateStr);
  return daysFromCivil(y, m, d);
}

export function fromDayNumber(n) {
  const { y, m, d } = civilFromDays(n);
  return formatDate(y, m, d);
}

export function addDays(dateStr, n) {
  return fromDayNumber(toDayNumber(dateStr) + n);
}

/** b - a in whole days. */
export function diffDays(a, b) {
  return toDayNumber(b) - toDayNumber(a);
}

export function compareDates(a, b) {
  return a < b ? -1 : a > b ? 1 : 0; // ISO strings sort lexicographically
}

export function compareMonths(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function addMonths(monthStr, n) {
  const { y, m } = parseMonth(monthStr);
  const idx = y * 12 + (m - 1) + n;
  return formatMonth(Math.floor(idx / 12), (((idx % 12) + 12) % 12) + 1);
}

export function monthOf(dateStr) {
  return dateStr.slice(0, 7);
}

export function lastDayOfMonth(monthStr) {
  const { y, m } = parseMonth(monthStr);
  return formatDate(y, m, daysInMonth(y, m));
}

/** Day `day` of the month, clamped to the month's last day (31 -> 30 Nov, 30 -> 28/29 Feb). */
export function clampedDayInMonth(monthStr, day) {
  const { y, m } = parseMonth(monthStr);
  return formatDate(y, m, Math.min(Math.max(1, day), daysInMonth(y, m)));
}

/** Inclusive list of months from a to b. Empty if a > b. */
export function monthRange(a, b) {
  const out = [];
  for (let cur = a; cur <= b; cur = addMonths(cur, 1)) out.push(cur);
  return out;
}

export function minMonth(a, b) {
  return a <= b ? a : b;
}

/** Today's calendar date in the given IANA zone (default Europe/Vienna). */
export function todayInZone(timeZone = APP_TIME_ZONE, now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const get = (t) => parts.find((p) => p.type === t).value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}

// --- Display helpers (English UI) ---

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export function monthLabel(monthStr, { short = false } = {}) {
  const { y, m } = parseMonth(monthStr);
  const name = MONTH_NAMES[m - 1];
  return `${short ? name.slice(0, 3) : name} ${y}`;
}

export function dateLabel(dateStr, { withYear = true } = {}) {
  const { y, m, d } = parseDate(dateStr);
  return `${d} ${MONTH_NAMES[m - 1].slice(0, 3)}${withYear ? ` ${y}` : ''}`;
}
