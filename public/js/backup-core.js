// Pure backup logic: format, validation, merge. No DOM, no IndexedDB.
// Photos appear here with `data` (a data: URL) or `blob`; this module never touches the bytes.

import { validateEdition, validateSubscription } from './model.js';
import { editionKey } from './status.js';

export const BACKUP_APP = 'briefkasten';
export const BACKUP_VERSION = 1;

/** Throws a readable Error if `data` is not a usable Briefkasten backup. */
export function validateBackup(data) {
  if (!data || typeof data !== 'object') throw new Error('This file is not a Briefkasten backup.');
  if (data.app !== BACKUP_APP) throw new Error('This file is not a Briefkasten backup.');
  if (typeof data.version !== 'number' || data.version > BACKUP_VERSION) {
    throw new Error('This backup was made by a newer version of the app.');
  }
  for (const k of ['subscriptions', 'editions', 'photos']) {
    if (!Array.isArray(data[k])) throw new Error(`Backup is missing "${k}".`);
  }
  data.subscriptions.forEach((s, i) => {
    const errs = validateSubscription(s);
    if (errs.length) throw new Error(`Subscription ${i + 1} is invalid: ${errs.join(' ')}`);
  });
  data.editions.forEach((e, i) => {
    const errs = validateEdition(e);
    if (errs.length) throw new Error(`Logged month ${i + 1} is invalid: ${errs.join(' ')}`);
  });
  data.photos.forEach((p, i) => {
    if (!p.id || !p.editionId || (typeof p.data !== 'string' && !p.blob)) throw new Error(`Photo ${i + 1} is invalid.`);
  });
  return data;
}

/** Short summary for the import preview. */
export function summarize(data) {
  const months = data.editions.map((e) => e.issueMonth).sort();
  return {
    exportedAt: data.exportedAt ?? null,
    subscriptions: data.subscriptions.length,
    subscriptionNames: data.subscriptions.map((s) => s.name).sort((a, b) => a.localeCompare(b)),
    editions: data.editions.length,
    photos: data.photos.length,
    firstMonth: months[0] ?? null,
    lastMonth: months.at(-1) ?? null,
  };
}

const newer = (a, b) => String(a?.updatedAt ?? '') > String(b?.updatedAt ?? '');

/**
 * Merge `incoming` into `local`. Returns the complete resulting data set.
 * - Subscriptions: matched by id; the one with the newer updatedAt wins.
 * - Logged months: matched by (subscription, month); newer updatedAt wins,
 *   photos of both are kept.
 * - Photos: added if missing. Orphans (no edition) are dropped.
 */
export function mergeData(local, incoming) {
  const subs = new Map(local.subscriptions.map((s) => [s.id, s]));
  for (const s of incoming.subscriptions) {
    const cur = subs.get(s.id);
    if (!cur || newer(s, cur)) subs.set(s.id, s);
  }

  const eds = new Map(local.editions.map((e) => [editionKey(e.subscriptionId, e.issueMonth), e]));
  const remap = new Map(); // losing edition id -> winning edition id
  for (const e of incoming.editions) {
    const key = editionKey(e.subscriptionId, e.issueMonth);
    const cur = eds.get(key);
    if (!cur) {
      eds.set(key, e);
      continue;
    }
    const [win, lose] = newer(e, cur) ? [e, cur] : [cur, e];
    if (lose.id !== win.id) remap.set(lose.id, win.id);
    eds.set(key, { ...win, photoIds: [...new Set([...win.photoIds, ...lose.photoIds])] });
  }

  const photos = new Map(local.photos.map((p) => [p.id, p]));
  for (const p of incoming.photos) if (!photos.has(p.id)) photos.set(p.id, p);

  return finalize([...subs.values()], [...eds.values()], [...photos.values()], remap);
}

/** Drop dangling references so the data set is self-consistent. */
export function finalize(subscriptions, editions, photos, remap = new Map()) {
  const subIds = new Set(subscriptions.map((s) => s.id));
  const keptEditions = editions.filter((e) => subIds.has(e.subscriptionId));
  const edIds = new Set(keptEditions.map((e) => e.id));
  const keptPhotos = photos
    .map((p) => (remap.has(p.editionId) ? { ...p, editionId: remap.get(p.editionId) } : p))
    .filter((p) => edIds.has(p.editionId));
  const photoIdsByEdition = new Map();
  for (const p of keptPhotos) {
    if (!photoIdsByEdition.has(p.editionId)) photoIdsByEdition.set(p.editionId, new Set());
    photoIdsByEdition.get(p.editionId).add(p.id);
  }
  const fixedEditions = keptEditions.map((e) => {
    const have = photoIdsByEdition.get(e.id) ?? new Set();
    const ids = [...new Set([...e.photoIds.filter((id) => have.has(id)), ...have])];
    return ids.length === e.photoIds.length && ids.every((id, i) => id === e.photoIds[i]) ? e : { ...e, photoIds: ids };
  });
  return { subscriptions, editions: fixedEditions, photos: keptPhotos };
}
