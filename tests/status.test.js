import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  STATUS,
  arrivalsInMonth,
  computeStatus,
  defaultTransitWeeks,
  expectedByFor,
  isActiveInMonth,
  issueMonths,
  mailDateFor,
  monthView,
  overdueList,
  subscriptionTimeline,
} from '../public/js/status.js';

const sub = (over = {}) => ({
  id: 's1',
  name: 'The Paris Letter',
  country: 'US',
  startMonth: '2026-01',
  endMonth: null,
  mailDay: 20,
  transitWeeks: 6,
  ...over,
});

const ed = (over = {}) => ({
  id: 'e-' + Math.random(),
  subscriptionId: 's1',
  issueMonth: '2026-09',
  status: 'received',
  receivedDate: '2026-11-03',
  note: '',
  photoIds: [],
  ...over,
});

test('default transit weeks by country', () => {
  assert.equal(defaultTransitWeeks('UK'), 2);
  assert.equal(defaultTransitWeeks('us'), 6);
  assert.equal(defaultTransitWeeks('France'), 4);
  assert.equal(defaultTransitWeeks(''), 4);
});

test('acceptance: US, mailed 20th, 6 weeks: in transit through 1 Nov, overdue from 2 Nov', () => {
  const s = sub();
  assert.equal(mailDateFor(s, '2026-09'), '2026-09-20');
  assert.equal(expectedByFor(s, '2026-09'), '2026-11-01');
  assert.equal(computeStatus(s, '2026-09', null, '2026-09-19').status, STATUS.UPCOMING);
  assert.equal(computeStatus(s, '2026-09', null, '2026-09-20').status, STATUS.IN_TRANSIT);
  assert.equal(computeStatus(s, '2026-09', null, '2026-11-01').status, STATUS.IN_TRANSIT);
  const r = computeStatus(s, '2026-09', null, '2026-11-02');
  assert.equal(r.status, STATUS.OVERDUE);
  assert.equal(r.overdueSince, '2026-11-02');
  assert.equal(r.daysOverdue, 1);
  assert.equal(computeStatus(s, '2026-09', null, '2026-11-29').daysOverdue, 28);
});

test('month-end clamping: mailDay 31 in a 30-day month', () => {
  const s = sub({ mailDay: 31, transitWeeks: 2 });
  assert.equal(mailDateFor(s, '2026-11'), '2026-11-30');
  assert.equal(mailDateFor(s, '2026-12'), '2026-12-31');
  assert.equal(expectedByFor(s, '2026-11'), '2026-12-14');
});

test('null mailDay uses the last day of the month', () => {
  const s = sub({ mailDay: null, transitWeeks: 2 });
  assert.equal(mailDateFor(s, '2026-11'), '2026-11-30');
  assert.equal(mailDateFor(s, '2026-01'), '2026-01-31');
  assert.equal(computeStatus(s, '2026-11', null, '2026-11-29').status, STATUS.UPCOMING);
  assert.equal(computeStatus(s, '2026-11', null, '2026-11-30').status, STATUS.IN_TRANSIT);
});

test('leap years: February clamping', () => {
  const s = sub({ mailDay: 30, transitWeeks: 1 });
  assert.equal(mailDateFor(s, '2024-02'), '2024-02-29');
  assert.equal(mailDateFor(s, '2025-02'), '2025-02-28');
  assert.equal(expectedByFor(s, '2024-02'), '2024-03-07');
  assert.equal(expectedByFor(s, '2025-02'), '2025-03-07');
  const n = sub({ mailDay: null, transitWeeks: 0 });
  assert.equal(mailDateFor(n, '2028-02'), '2028-02-29');
  assert.equal(mailDateFor(n, '2100-02'), '2100-02-28');
});

test('year boundary: December issue expected in January', () => {
  const s = sub({ mailDay: 20, transitWeeks: 6 });
  assert.equal(expectedByFor(s, '2026-12'), '2027-01-31');
  assert.equal(computeStatus(s, '2026-12', null, '2027-01-31').status, STATUS.IN_TRANSIT);
  assert.equal(computeStatus(s, '2026-12', null, '2027-02-01').status, STATUS.OVERDUE);
});

test('year boundary: issue months span years', () => {
  const s = sub({ startMonth: '2025-11' });
  assert.deepEqual(issueMonths(s, '2026-02-10'), ['2025-11', '2025-12', '2026-01', '2026-02']);
});

test('issue months stop at the current month, and before it if startMonth is in the future', () => {
  assert.equal(issueMonths(sub(), '2026-11-29').at(-1), '2026-11');
  assert.deepEqual(issueMonths(sub({ startMonth: '2027-01' }), '2026-11-29'), []);
});

test('endMonth limits issue months and activity (inclusive)', () => {
  const s = sub({ startMonth: '2026-01', endMonth: '2026-04' });
  assert.deepEqual(issueMonths(s, '2026-11-29'), ['2026-01', '2026-02', '2026-03', '2026-04']);
  assert.ok(isActiveInMonth(s, '2026-04'));
  assert.ok(!isActiveInMonth(s, '2026-05'));
  assert.ok(!isActiveInMonth(s, '2025-12'));
  // Overdue only within the range
  const od = overdueList([s], [], '2026-11-29');
  assert.deepEqual(od.map((r) => r.issueMonth), ['2026-01', '2026-02', '2026-03', '2026-04']);
  // endMonth in the future: current month is the limit
  assert.equal(issueMonths(sub({ endMonth: '2027-06' }), '2026-11-29').at(-1), '2026-11');
});

test('edition overrides computed status', () => {
  const s = sub();
  const today = '2026-12-15'; // September would be overdue
  assert.equal(computeStatus(s, '2026-09', null, today).status, STATUS.OVERDUE);
  const rec = computeStatus(s, '2026-09', ed(), today);
  assert.equal(rec.status, STATUS.RECEIVED);
  assert.equal(rec.receivedDate, '2026-11-03');
  assert.equal(rec.daysOverdue, undefined);
  assert.equal(computeStatus(s, '2026-09', ed({ status: 'lost', receivedDate: null }), today).status, STATUS.LOST);
  assert.equal(computeStatus(s, '2026-09', ed({ status: 'skipped', receivedDate: null }), today).status, STATUS.SKIPPED);
  // A stored status also overrides "upcoming" (e.g. sender announced a skip in advance)
  assert.equal(
    computeStatus(s, '2026-12', ed({ issueMonth: '2026-12', status: 'skipped', receivedDate: null }), '2026-12-01').status,
    STATUS.SKIPPED,
  );
});

test('edition with no status (note only) does not override', () => {
  const s = sub();
  const r = computeStatus(s, '2026-09', ed({ status: null, receivedDate: null, note: 'asked sender' }), '2026-12-15');
  assert.equal(r.status, STATUS.OVERDUE);
  assert.equal(r.edition.note, 'asked sender');
});

test('editing transitWeeks retroactively changes computed results, but not stored editions', () => {
  const today = '2026-11-15';
  const before = sub({ transitWeeks: 6 });
  const after = { ...before, transitWeeks: 10 };
  const editions = [ed({ issueMonth: '2026-08', receivedDate: '2026-10-01' })];
  const statusOf = (s) => Object.fromEntries(subscriptionTimeline(s, editions, today).map((r) => [r.issueMonth, r.status]));
  const b = statusOf(before);
  const a = statusOf(after);
  assert.equal(b['2026-09'], STATUS.OVERDUE); // expected by 1 Nov
  assert.equal(a['2026-09'], STATUS.IN_TRANSIT); // expected by 29 Nov
  assert.equal(b['2026-08'], STATUS.RECEIVED);
  assert.equal(a['2026-08'], STATUS.RECEIVED);
  assert.ok(overdueList([after], editions, today).length < overdueList([before], editions, today).length);
});

test('fractional transitWeeks round to whole days', () => {
  assert.equal(expectedByFor(sub({ mailDay: 1, transitWeeks: 2.5 }), '2026-11'), '2026-11-19'); // 17.5 -> 18
});

test('acceptance: September issue logged 3 Nov appears under Sep (issue) and Nov (arrival)', () => {
  const subs = [sub()];
  const editions = [ed()];
  const today = '2026-11-29';
  const sep = monthView(subs, editions, '2026-09', today);
  assert.equal(sep.length, 1);
  assert.equal(sep[0].status, STATUS.RECEIVED);
  assert.equal(arrivalsInMonth(subs, editions, '2026-11').length, 1);
  assert.equal(arrivalsInMonth(subs, editions, '2026-11')[0].edition.issueMonth, '2026-09');
  assert.equal(arrivalsInMonth(subs, editions, '2026-09').length, 0);
});

test('month view lists only subscriptions active that month', () => {
  const subs = [sub({ id: 'a', name: 'A' }), sub({ id: 'b', name: 'B', startMonth: '2026-10' }), sub({ id: 'c', name: 'C', endMonth: '2026-08' })];
  assert.deepEqual(monthView(subs, [], '2026-09', '2026-11-29').map((r) => r.subscription.id), ['a']);
  assert.deepEqual(monthView(subs, [], '2026-10', '2026-11-29').map((r) => r.subscription.id), ['a', 'b']);
});

test('future months in month view are upcoming', () => {
  const r = monthView([sub()], [], '2027-01', '2026-11-29');
  assert.equal(r[0].status, STATUS.UPCOMING);
});

test('overdue list: oldest first, across subscriptions', () => {
  const uk = sub({ id: 'uk', name: 'UK Letter', country: 'UK', mailDay: 1, transitWeeks: 2, startMonth: '2026-10' });
  const us = sub({ id: 'us', name: 'US Letter', startMonth: '2026-08' });
  const list = overdueList([uk, us], [], '2026-11-29');
  const keys = list.map((r) => `${r.subscription.id}:${r.issueMonth}`);
  // us Aug: expected 1 Oct; us Sep: 1 Nov; uk Oct: 15 Oct; uk Nov: 15 Nov
  assert.deepEqual(keys, ['us:2026-08', 'uk:2026-10', 'us:2026-09', 'uk:2026-11']);
  for (let i = 1; i < list.length; i++) assert.ok(list[i - 1].overdueSince <= list[i].overdueSince);
});

test('arrivals ignore lost/skipped and editions of deleted subscriptions', () => {
  const subs = [sub()];
  const editions = [
    ed({ issueMonth: '2026-08', receivedDate: '2026-11-10' }),
    ed({ issueMonth: '2026-07', status: 'lost', receivedDate: null }),
    ed({ subscriptionId: 'gone', receivedDate: '2026-11-05' }),
  ];
  assert.deepEqual(arrivalsInMonth(subs, editions, '2026-11').map((r) => r.edition.issueMonth), ['2026-08']);
});
