import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyNote, applyStatus, newEdition, newSubscription, validateEdition, validateSubscription } from '../public/js/model.js';

const key = { subscriptionId: 's1', issueMonth: '2026-09' };

test('writing a note on an unlogged month marks it received today', () => {
  const e = applyNote(null, key, '  Sunflowers ', '2026-11-29');
  assert.equal(e.status, 'received');
  assert.equal(e.receivedDate, '2026-11-29');
  assert.equal(e.note, 'Sunflowers');
  assert.deepEqual(validateEdition(e), []);
});

test('writing a note keeps an existing status and date', () => {
  const lost = applyStatus(null, key, 'lost');
  assert.equal(applyNote(lost, key, 'never came', '2026-11-29').status, 'lost');
  const rec = applyStatus(null, key, 'received', { receivedDate: '2026-11-03' });
  const e = applyNote(rec, key, 'Harbour', '2026-11-29');
  assert.equal(e.receivedDate, '2026-11-03');
  assert.equal(e.id, rec.id);
});

test('changing status keeps note and clears received date when not received', () => {
  const rec = applyNote(null, key, 'Harbour', '2026-11-29');
  const skipped = applyStatus(rec, key, 'skipped');
  assert.equal(skipped.note, 'Harbour');
  assert.equal(skipped.receivedDate, null);
  assert.deepEqual(validateEdition(skipped), []);
});

test('validation', () => {
  assert.ok(validateEdition(newEdition({ ...key, status: null })).length > 0);
  assert.ok(validateEdition(newEdition({ ...key, status: 'received', receivedDate: null })).length > 0);
  const s = newSubscription({ name: 'Sample Letter A', country: 'US', startMonth: '2026-01' });
  assert.equal(s.transitWeeks, 6);
  assert.deepEqual(validateSubscription(s), []);
  assert.ok(validateSubscription({ ...s, endMonth: '2025-12' }).length > 0);
  assert.ok(validateSubscription({ ...s, mailDay: 32 }).length > 0);
});
