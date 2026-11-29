import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  addDays,
  addMonths,
  clampedDayInMonth,
  daysInMonth,
  diffDays,
  fromDayNumber,
  isLeapYear,
  isValidDate,
  isValidMonth,
  lastDayOfMonth,
  monthRange,
  toDayNumber,
  todayInZone,
} from '../public/js/dates.js';

test('leap years', () => {
  assert.equal(isLeapYear(2024), true);
  assert.equal(isLeapYear(2025), false);
  assert.equal(isLeapYear(1900), false);
  assert.equal(isLeapYear(2000), true);
  assert.equal(daysInMonth(2024, 2), 29);
  assert.equal(daysInMonth(2026, 2), 28);
  assert.equal(daysInMonth(2026, 11), 30);
});

test('validation', () => {
  assert.ok(isValidMonth('2026-09'));
  assert.ok(!isValidMonth('2026-13'));
  assert.ok(!isValidMonth('2026-9'));
  assert.ok(isValidDate('2024-02-29'));
  assert.ok(!isValidDate('2025-02-29'));
  assert.ok(!isValidDate('2026-11-31'));
});

test('day numbers round-trip', () => {
  assert.equal(toDayNumber('1970-01-01'), 0);
  for (const d of ['1999-12-31', '2000-02-29', '2024-02-29', '2026-11-29', '2100-03-01']) {
    assert.equal(fromDayNumber(toDayNumber(d)), d);
  }
});

test('addDays across month, year and leap boundaries', () => {
  assert.equal(addDays('2026-09-20', 42), '2026-11-01');
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2024-02-28', 1), '2024-02-29');
  assert.equal(addDays('2025-02-28', 1), '2025-03-01');
  assert.equal(addDays('2027-01-01', -1), '2026-12-31');
  assert.equal(diffDays('2026-11-01', '2026-11-02'), 1);
  assert.equal(diffDays('2026-12-25', '2027-01-05'), 11);
});

test('DST change does not shift dates (Vienna: 25 Oct 2026)', () => {
  assert.equal(addDays('2026-10-24', 2), '2026-10-26');
  assert.equal(addDays('2026-03-28', 2), '2026-03-30');
});

test('months', () => {
  assert.equal(addMonths('2026-12', 1), '2027-01');
  assert.equal(addMonths('2027-01', -1), '2026-12');
  assert.equal(addMonths('2026-05', -17), '2024-12');
  assert.deepEqual(monthRange('2026-11', '2027-02'), ['2026-11', '2026-12', '2027-01', '2027-02']);
  assert.deepEqual(monthRange('2027-01', '2026-12'), []);
  assert.equal(lastDayOfMonth('2024-02'), '2024-02-29');
  assert.equal(clampedDayInMonth('2026-11', 31), '2026-11-30');
  assert.equal(clampedDayInMonth('2025-02', 30), '2025-02-28');
});

test('todayInZone uses Vienna calendar date, not UTC', () => {
  // 23:30 UTC on 31 Dec 2026 is already 1 Jan 2027 in Vienna (UTC+1).
  assert.equal(todayInZone('Europe/Vienna', new Date('2026-12-31T23:30:00Z')), '2027-01-01');
  // 22:30 UTC on 30 Jun is 00:30 on 1 Jul in Vienna (UTC+2, summer time).
  assert.equal(todayInZone('Europe/Vienna', new Date('2026-06-30T22:30:00Z')), '2026-07-01');
});
