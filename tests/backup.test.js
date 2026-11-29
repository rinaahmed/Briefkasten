import { test } from 'node:test';
import assert from 'node:assert/strict';
import { finalize, mergeData, summarize, validateBackup } from '../public/js/backup-core.js';

const sub = (id, updatedAt = '2026-01-01T00:00:00Z', over = {}) => ({
  id, name: `Sample ${id}`, sender: '', country: 'UK', startMonth: '2026-01', endMonth: null,
  mailDay: null, transitWeeks: 2, notes: '', createdAt: updatedAt, updatedAt, ...over,
});
const ed = (id, subscriptionId, issueMonth, updatedAt = '2026-02-01T00:00:00Z', over = {}) => ({
  id, subscriptionId, issueMonth, status: 'received', receivedDate: '2026-02-10', note: '',
  photoIds: [], createdAt: updatedAt, updatedAt, ...over,
});
const photo = (id, editionId) => ({ id, editionId, width: 10, height: 10, createdAt: '', data: 'data:image/jpeg;base64,AA==' });
const backup = (o) => ({ app: 'briefkasten', version: 1, exportedAt: '2026-11-29T00:00:00Z', subscriptions: [], editions: [], photos: [], ...o });

test('validateBackup accepts a good file and rejects bad ones', () => {
  assert.ok(validateBackup(backup({ subscriptions: [sub('a')], editions: [ed('e', 'a', '2026-01')] })));
  assert.throws(() => validateBackup({ hello: 1 }), /not a Briefkasten backup/);
  assert.throws(() => validateBackup(backup({ version: 99 })), /newer version/);
  assert.throws(() => validateBackup(backup({ editions: undefined })), /missing "editions"/);
  assert.throws(() => validateBackup(backup({ subscriptions: [sub('a', undefined, { name: '' })] })), /Subscription 1/);
  assert.throws(() => validateBackup(backup({ photos: [{ id: 'p' }] })), /Photo 1/);
});

test('summarize', () => {
  const s = summarize(backup({ subscriptions: [sub('b'), sub('a')], editions: [ed('1', 'a', '2026-05'), ed('2', 'a', '2026-02')], photos: [photo('p', '1')] }));
  assert.equal(s.subscriptions, 2);
  assert.deepEqual(s.subscriptionNames, ['Sample a', 'Sample b']);
  assert.equal(s.firstMonth, '2026-02');
  assert.equal(s.lastMonth, '2026-05');
  assert.equal(s.photos, 1);
});

test('merge: newer subscription wins, new ones are added', () => {
  const local = { subscriptions: [sub('a', '2026-03-01T00:00:00Z', { name: 'Local' }), sub('b')], editions: [], photos: [] };
  const inc = { subscriptions: [sub('a', '2026-02-01T00:00:00Z', { name: 'Old' }), sub('c')], editions: [], photos: [] };
  const r = mergeData(local, inc);
  assert.deepEqual(r.subscriptions.map((s) => s.id).sort(), ['a', 'b', 'c']);
  assert.equal(r.subscriptions.find((s) => s.id === 'a').name, 'Local');
  const r2 = mergeData(local, { ...inc, subscriptions: [sub('a', '2026-04-01T00:00:00Z', { name: 'Newer' })] });
  assert.equal(r2.subscriptions.find((s) => s.id === 'a').name, 'Newer');
});

test('merge: same month with different ids keeps one edition, newer wins, photos from both kept', () => {
  const local = {
    subscriptions: [sub('a')],
    editions: [ed('L', 'a', '2026-05', '2026-06-01T00:00:00Z', { note: 'local', photoIds: ['p1'] })],
    photos: [photo('p1', 'L')],
  };
  const inc = {
    subscriptions: [sub('a')],
    editions: [ed('I', 'a', '2026-05', '2026-07-01T00:00:00Z', { note: 'incoming', photoIds: ['p2'] })],
    photos: [photo('p2', 'I')],
  };
  const r = mergeData(local, inc);
  assert.equal(r.editions.length, 1);
  assert.equal(r.editions[0].id, 'I');
  assert.equal(r.editions[0].note, 'incoming');
  assert.deepEqual(r.editions[0].photoIds.sort(), ['p1', 'p2']);
  assert.ok(r.photos.every((p) => p.editionId === 'I'));
});

test('merge is idempotent', () => {
  const data = { subscriptions: [sub('a')], editions: [ed('e', 'a', '2026-03', undefined, { photoIds: ['p'] })], photos: [photo('p', 'e')] };
  const r = mergeData(data, data);
  assert.equal(r.subscriptions.length, 1);
  assert.equal(r.editions.length, 1);
  assert.equal(r.photos.length, 1);
  assert.deepEqual(r.editions[0].photoIds, ['p']);
});

test('finalize drops orphans and dangling photo ids', () => {
  const r = finalize(
    [sub('a')],
    [ed('e1', 'a', '2026-01', undefined, { photoIds: ['p1', 'gone'] }), ed('e2', 'deleted', '2026-01')],
    [photo('p1', 'e1'), photo('p2', 'e2'), photo('p3', 'nowhere')],
  );
  assert.deepEqual(r.editions.map((e) => e.id), ['e1']);
  assert.deepEqual(r.editions[0].photoIds, ['p1']);
  assert.deepEqual(r.photos.map((p) => p.id), ['p1']);
});
