// Pure record factories and validation. No DOM, no IndexedDB.

import { isValidDate, isValidMonth } from './dates.js';
import { STORED_STATUSES, defaultTransitWeeks } from './status.js';

const uuid = () => globalThis.crypto.randomUUID();
const nowIso = () => new Date().toISOString();

export function newSubscription(fields = {}) {
  const now = nowIso();
  const country = (fields.country ?? 'UK').trim();
  return {
    id: uuid(),
    name: '',
    sender: '',
    country,
    startMonth: '',
    endMonth: null,
    mailDay: null,
    transitWeeks: defaultTransitWeeks(country),
    notes: '',
    createdAt: now,
    updatedAt: now,
    ...fields,
  };
}

export function newEdition(fields = {}) {
  const now = nowIso();
  return {
    id: uuid(),
    subscriptionId: '',
    issueMonth: '',
    status: 'received',
    receivedDate: null,
    note: '',
    photoIds: [],
    createdAt: now,
    updatedAt: now,
    ...fields,
  };
}

/** Returns an array of human-readable errors; empty means valid. */
export function validateSubscription(s) {
  const errors = [];
  if (!s.id) errors.push('Missing id.');
  if (!String(s.name ?? '').trim()) errors.push('Name is required.');
  if (!String(s.country ?? '').trim()) errors.push('Country is required.');
  if (!isValidMonth(s.startMonth)) errors.push('Start month must be YYYY-MM.');
  if (s.endMonth != null) {
    if (!isValidMonth(s.endMonth)) errors.push('End month must be YYYY-MM.');
    else if (isValidMonth(s.startMonth) && s.endMonth < s.startMonth) errors.push('End month is before start month.');
  }
  if (s.mailDay != null && !(Number.isInteger(s.mailDay) && s.mailDay >= 1 && s.mailDay <= 31)) {
    errors.push('Mail day must be 1–31 or empty.');
  }
  if (!(typeof s.transitWeeks === 'number' && Number.isFinite(s.transitWeeks) && s.transitWeeks >= 0)) {
    errors.push('Transit weeks must be a number ≥ 0.');
  }
  return errors;
}

export function validateEdition(e) {
  const errors = [];
  if (!e.id) errors.push('Missing id.');
  if (!e.subscriptionId) errors.push('Missing subscription.');
  if (!isValidMonth(e.issueMonth)) errors.push('Issue month must be YYYY-MM.');
  if (!STORED_STATUSES.includes(e.status)) errors.push(`Unknown status: ${e.status}`);
  if (e.status === 'received') {
    if (!isValidDate(e.receivedDate)) errors.push('Received date must be YYYY-MM-DD.');
  } else if (e.receivedDate != null) {
    errors.push('Received date is only allowed for received editions.');
  }
  if (!Array.isArray(e.photoIds)) errors.push('photoIds must be an array.');
  return errors;
}

/**
 * Set the month's note (e.g. its theme/motif). Writing a note on a month that
 * has no edition yet means the letter is here: it is marked received today.
 * Existing editions keep their status and received date.
 */
export function applyNote(existing, { subscriptionId, issueMonth }, note, today) {
  const text = String(note ?? '').trim();
  if (existing) return { ...existing, note: text };
  return newEdition({ subscriptionId, issueMonth, status: 'received', receivedDate: today, note: text });
}

/** Mark a month received / lost / skipped, keeping note and photos. */
export function applyStatus(existing, { subscriptionId, issueMonth }, status, { receivedDate = null } = {}) {
  const base = existing ?? newEdition({ subscriptionId, issueMonth });
  return { ...base, status, receivedDate: status === 'received' ? receivedDate : null };
}
