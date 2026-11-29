// Pure status algorithm. No DOM, no IndexedDB. All dates are "YYYY-MM-DD"
// local calendar dates; `today` is always passed in so results are testable.

import {
  addDays,
  clampedDayInMonth,
  diffDays,
  lastDayOfMonth,
  minMonth,
  monthOf,
  monthRange,
} from './dates.js';

export const STATUS = Object.freeze({
  RECEIVED: 'received',
  LOST: 'lost',
  SKIPPED: 'skipped',
  UPCOMING: 'upcoming',
  IN_TRANSIT: 'in_transit',
  OVERDUE: 'overdue',
});

/** Statuses that can be stored on an Edition. */
export const STORED_STATUSES = Object.freeze([STATUS.RECEIVED, STATUS.LOST, STATUS.SKIPPED]);

export const DEFAULT_TRANSIT_WEEKS = Object.freeze({ UK: 2, US: 6 });
export const FALLBACK_TRANSIT_WEEKS = 4;

export function defaultTransitWeeks(country) {
  const key = String(country ?? '').trim().toUpperCase();
  return DEFAULT_TRANSIT_WEEKS[key] ?? FALLBACK_TRANSIT_WEEKS;
}

/** Date the sender mails the issue for `issueMonth`. */
export function mailDateFor(sub, issueMonth) {
  return sub.mailDay == null ? lastDayOfMonth(issueMonth) : clampedDayInMonth(issueMonth, sub.mailDay);
}

/** Last day the issue may still legitimately be in transit. */
export function expectedByFor(sub, issueMonth) {
  return addDays(mailDateFor(sub, issueMonth), Math.round(Number(sub.transitWeeks) * 7));
}

/** True if the subscription covers `month` (start <= month <= end, end null = open). */
export function isActiveInMonth(sub, month) {
  return sub.startMonth <= month && (sub.endMonth == null || month <= sub.endMonth);
}

/** Issue months to evaluate: startMonth .. min(endMonth, current month). */
export function issueMonths(sub, today) {
  const current = monthOf(today);
  const last = sub.endMonth == null ? current : minMonth(sub.endMonth, current);
  return monthRange(sub.startMonth, last);
}

export const editionKey = (subscriptionId, issueMonth) => `${subscriptionId}|${issueMonth}`;

/** Map "subId|YYYY-MM" -> edition. */
export function indexEditions(editions) {
  const map = new Map();
  for (const e of editions) map.set(editionKey(e.subscriptionId, e.issueMonth), e);
  return map;
}

/**
 * Status of one issue month of one subscription.
 * An edition with a stored status overrides the computed status. An edition
 * with status null (note/photos only) does not.
 */
export function computeStatus(sub, issueMonth, edition, today) {
  const mailDate = mailDateFor(sub, issueMonth);
  const expectedBy = expectedByFor(sub, issueMonth);
  const base = { subscriptionId: sub.id, issueMonth, mailDate, expectedBy, edition: edition ?? null };

  if (edition && STORED_STATUSES.includes(edition.status)) {
    return {
      ...base,
      status: edition.status,
      receivedDate: edition.status === STATUS.RECEIVED ? edition.receivedDate : null,
    };
  }
  if (today < mailDate) return { ...base, status: STATUS.UPCOMING };
  if (today <= expectedBy) return { ...base, status: STATUS.IN_TRANSIT };
  return {
    ...base,
    status: STATUS.OVERDUE,
    overdueSince: addDays(expectedBy, 1),
    daysOverdue: diffDays(expectedBy, today),
  };
}

/** Statuses for every issue month of a subscription up to today. */
export function subscriptionTimeline(sub, editions, today) {
  const idx = indexEditions(editions.filter((e) => e.subscriptionId === sub.id));
  return issueMonths(sub, today).map((m) => computeStatus(sub, m, idx.get(editionKey(sub.id, m)), today));
}

/** Month view, by issue month: every subscription active in `month`. */
export function monthView(subs, editions, month, today) {
  const idx = indexEditions(editions);
  return subs
    .filter((s) => isActiveInMonth(s, month))
    .map((s) => ({ subscription: s, ...computeStatus(s, month, idx.get(editionKey(s.id, month)), today) }))
    .sort((a, b) => a.subscription.name.localeCompare(b.subscription.name));
}

/** All overdue issues across all subscriptions, oldest first. */
export function overdueList(subs, editions, today) {
  const idx = indexEditions(editions);
  const out = [];
  for (const s of subs) {
    for (const m of issueMonths(s, today)) {
      const r = computeStatus(s, m, idx.get(editionKey(s.id, m)), today);
      if (r.status === STATUS.OVERDUE) out.push({ subscription: s, ...r });
    }
  }
  return out.sort(
    (a, b) =>
      a.overdueSince.localeCompare(b.overdueSince) ||
      a.issueMonth.localeCompare(b.issueMonth) ||
      a.subscription.name.localeCompare(b.subscription.name),
  );
}

/** Month view, by arrival: received editions whose receivedDate falls in `month`. */
export function arrivalsInMonth(subs, editions, month) {
  const byId = new Map(subs.map((s) => [s.id, s]));
  return editions
    .filter((e) => e.status === STATUS.RECEIVED && e.receivedDate && monthOf(e.receivedDate) === month)
    .map((e) => ({ subscription: byId.get(e.subscriptionId) ?? null, edition: e }))
    .filter((r) => r.subscription)
    .sort(
      (a, b) =>
        a.edition.receivedDate.localeCompare(b.edition.receivedDate) ||
        a.subscription.name.localeCompare(b.subscription.name),
    );
}
