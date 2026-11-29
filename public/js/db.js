// IndexedDB layer. Promise-based, no dependencies.

import { isEmptyEdition, validateEdition, validateSubscription } from './model.js';

export const DB_NAME = 'briefkasten';
export const DB_VERSION = 1;

const SUBS = 'subscriptions';
const EDS = 'editions';
const PHOTOS = 'photos';
const META = 'meta';
export const STORES = [SUBS, EDS, PHOTOS, META];

let dbPromise = null;

export function openDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(SUBS)) db.createObjectStore(SUBS, { keyPath: 'id' });
      if (!db.objectStoreNames.contains(EDS)) {
        const s = db.createObjectStore(EDS, { keyPath: 'id' });
        s.createIndex('bySubscription', 'subscriptionId');
        s.createIndex('bySubMonth', ['subscriptionId', 'issueMonth'], { unique: true });
        s.createIndex('byReceivedDate', 'receivedDate');
      }
      if (!db.objectStoreNames.contains(PHOTOS)) {
        const s = db.createObjectStore(PHOTOS, { keyPath: 'id' });
        s.createIndex('byEdition', 'editionId');
      }
      if (!db.objectStoreNames.contains(META)) db.createObjectStore(META, { keyPath: 'key' });
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      resolve(db);
    };
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('Database upgrade blocked by another open tab.'));
  });
  return dbPromise;
}

const reqP = (req) =>
  new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

/**
 * Run `fn(stores)` inside one transaction; resolves with fn's return value
 * once the transaction has committed.
 */
async function tx(storeNames, mode, fn) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const t = db.transaction(storeNames, mode);
    const stores = Object.fromEntries(storeNames.map((n) => [n, t.objectStore(n)]));
    let result;
    Promise.resolve()
      .then(() => fn(stores, t))
      .then((r) => (result = r))
      .catch((err) => {
        try {
          t.abort();
        } catch {
          /* already finished */
        }
        reject(err);
      });
    t.oncomplete = () => resolve(result);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error ?? new Error('Transaction aborted'));
  });
}

const touch = (rec) => ({ ...rec, updatedAt: new Date().toISOString() });

function assertValid(errors) {
  if (errors.length) throw new Error(errors.join(' '));
}

// ---------- Subscriptions ----------

export const getAllSubscriptions = () => tx([SUBS], 'readonly', (s) => reqP(s[SUBS].getAll()));
export const getSubscription = (id) => tx([SUBS], 'readonly', (s) => reqP(s[SUBS].get(id)));

export async function saveSubscription(sub) {
  const rec = touch(sub);
  assertValid(validateSubscription(rec));
  await tx([SUBS], 'readwrite', (s) => reqP(s[SUBS].put(rec)));
  return rec;
}

/** Deletes the subscription and all its editions and photos atomically. */
export function deleteSubscription(id) {
  return tx([SUBS, EDS, PHOTOS], 'readwrite', async (s) => {
    const eds = await reqP(s[EDS].index('bySubscription').getAll(id));
    for (const e of eds) {
      const photoKeys = await reqP(s[PHOTOS].index('byEdition').getAllKeys(e.id));
      for (const k of photoKeys) s[PHOTOS].delete(k);
      s[EDS].delete(e.id);
    }
    s[SUBS].delete(id);
  });
}

// ---------- Editions ----------

export const getAllEditions = () => tx([EDS], 'readonly', (s) => reqP(s[EDS].getAll()));
export const getEditionsForSubscription = (subscriptionId) =>
  tx([EDS], 'readonly', (s) => reqP(s[EDS].index('bySubscription').getAll(subscriptionId)));
export const getEdition = (subscriptionId, issueMonth) =>
  tx([EDS], 'readonly', (s) => reqP(s[EDS].index('bySubMonth').get([subscriptionId, issueMonth])));

/**
 * Insert or update the edition for (subscriptionId, issueMonth).
 * If one already exists for that pair, its id/createdAt are kept.
 * An edition that ends up empty (no status, note or photos) is deleted.
 * Resolves with the stored edition, or null if it was removed.
 */
export function saveEdition(edition) {
  return tx([EDS, PHOTOS], 'readwrite', async (s) => {
    const existing = await reqP(s[EDS].index('bySubMonth').get([edition.subscriptionId, edition.issueMonth]));
    const rec = touch({
      ...edition,
      ...(existing ? { id: existing.id, createdAt: existing.createdAt } : {}),
    });
    if (rec.status !== 'received') rec.receivedDate = null;
    assertValid(validateEdition(rec));
    if (isEmptyEdition(rec)) {
      if (existing) s[EDS].delete(existing.id);
      return null;
    }
    await reqP(s[EDS].put(rec));
    return rec;
  });
}

/** Deletes an edition and its photos. */
export function deleteEdition(id) {
  return tx([EDS, PHOTOS], 'readwrite', async (s) => {
    const photoKeys = await reqP(s[PHOTOS].index('byEdition').getAllKeys(id));
    for (const k of photoKeys) s[PHOTOS].delete(k);
    s[EDS].delete(id);
  });
}

// ---------- Photos ----------

export const getPhoto = (id) => tx([PHOTOS], 'readonly', (s) => reqP(s[PHOTOS].get(id)));
export const getPhotosForEdition = (editionId) =>
  tx([PHOTOS], 'readonly', (s) => reqP(s[PHOTOS].index('byEdition').getAll(editionId)));
export const getAllPhotos = () => tx([PHOTOS], 'readonly', (s) => reqP(s[PHOTOS].getAll()));

/** Stores a photo and appends its id to the edition's photoIds. */
export function addPhoto(photo) {
  return tx([EDS, PHOTOS], 'readwrite', async (s) => {
    const ed = await reqP(s[EDS].get(photo.editionId));
    if (!ed) throw new Error('Edition not found');
    s[PHOTOS].put(photo);
    s[EDS].put(touch({ ...ed, photoIds: [...ed.photoIds, photo.id] }));
    return photo;
  });
}

/** Removes a photo and its id from the edition (deleting the edition if it becomes empty). */
export function removePhoto(photoId) {
  return tx([EDS, PHOTOS], 'readwrite', async (s) => {
    const p = await reqP(s[PHOTOS].get(photoId));
    if (!p) return;
    s[PHOTOS].delete(photoId);
    const ed = await reqP(s[EDS].get(p.editionId));
    if (!ed) return;
    const next = touch({ ...ed, photoIds: ed.photoIds.filter((x) => x !== photoId) });
    if (isEmptyEdition(next)) s[EDS].delete(ed.id);
    else s[EDS].put(next);
  });
}

// ---------- Meta ----------

export const getMeta = async (key) => (await tx([META], 'readonly', (s) => reqP(s[META].get(key))))?.value;
export const setMeta = (key, value) => tx([META], 'readwrite', (s) => reqP(s[META].put({ key, value })));

// ---------- Bulk (backup) ----------

export function readAll() {
  return tx([SUBS, EDS, PHOTOS], 'readonly', async (s) => ({
    subscriptions: await reqP(s[SUBS].getAll()),
    editions: await reqP(s[EDS].getAll()),
    photos: await reqP(s[PHOTOS].getAll()),
  }));
}

export function clearAll() {
  return tx([SUBS, EDS, PHOTOS], 'readwrite', (s) => {
    s[SUBS].clear();
    s[EDS].clear();
    s[PHOTOS].clear();
  });
}

/** Writes raw records as-is (used by import). `replace` clears first. */
export function writeAll({ subscriptions = [], editions = [], photos = [] }, { replace = false } = {}) {
  return tx([SUBS, EDS, PHOTOS], 'readwrite', async (s) => {
    if (replace) {
      s[SUBS].clear();
      s[EDS].clear();
      s[PHOTOS].clear();
    }
    for (const r of subscriptions) s[SUBS].put(r);
    for (const r of editions) {
      // Respect the (subscriptionId, issueMonth) unique index: drop a clashing record with another id.
      const clash = await reqP(s[EDS].index('bySubMonth').get([r.subscriptionId, r.issueMonth]));
      if (clash && clash.id !== r.id) s[EDS].delete(clash.id);
      s[EDS].put(r);
    }
    for (const r of photos) s[PHOTOS].put(r);
  });
}
