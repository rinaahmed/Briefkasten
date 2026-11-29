// Browser side of backup: turn IndexedDB contents into one JSON file and back.

import { readAll, writeAll } from './db.js';
import { BACKUP_APP, BACKUP_VERSION, finalize, mergeData, summarize, validateBackup } from './backup-core.js';
import { todayInZone } from './dates.js';

function blobToDataURL(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

async function dataURLToBlob(dataUrl) {
  return (await fetch(dataUrl)).blob(); // data: URLs are handled locally, no network
}

/** Returns { file: File, counts } with everything on this device. */
export async function buildExportFile() {
  const { subscriptions, editions, photos } = await readAll();
  const outPhotos = [];
  for (const p of photos) {
    const { blob, ...rest } = p;
    outPhotos.push({ ...rest, data: await blobToDataURL(blob) });
  }
  const data = {
    app: BACKUP_APP,
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    subscriptions,
    editions,
    photos: outPhotos,
  };
  const name = `briefkasten-backup-${todayInZone()}.json`;
  const file = new File([JSON.stringify(data)], name, { type: 'application/json' });
  return { file, counts: { subscriptions: subscriptions.length, editions: editions.length, photos: photos.length } };
}

/**
 * Offer the file to the user. On phones the share sheet ("Save to Files",
 * AirDrop, mail…) is the reliable route; elsewhere fall back to a download.
 */
export async function deliverFile(file) {
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: file.name });
      return 'shared';
    } catch (err) {
      if (err?.name === 'AbortError') return 'cancelled';
      // fall through to download
    }
  }
  const url = URL.createObjectURL(file);
  const a = Object.assign(document.createElement('a'), { href: url, download: file.name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return 'downloaded';
}

/** Read and validate a backup file. Returns { data, summary } or throws. */
export async function readBackupFile(file) {
  let data;
  try {
    data = JSON.parse(await file.text());
  } catch {
    throw new Error('This file could not be read as a backup (not valid JSON).');
  }
  validateBackup(data);
  return { data, summary: summarize(data) };
}

/** mode: 'replace' (wipe, then restore) or 'merge' (combine with what is here). */
export async function importBackup(data, mode) {
  const photos = [];
  for (const p of data.photos) {
    const { data: url, ...rest } = p;
    photos.push({ ...rest, blob: p.blob ?? (await dataURLToBlob(url)) });
  }
  const incoming = { subscriptions: data.subscriptions, editions: data.editions, photos };
  const result =
    mode === 'merge'
      ? mergeData(await readAll(), incoming)
      : finalize(incoming.subscriptions, incoming.editions, incoming.photos);
  await writeAll(result, { replace: true });
  return result;
}
