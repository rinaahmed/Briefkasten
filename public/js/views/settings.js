import { readAll } from '../db.js';
import { setScreen, view } from './ui.js';

export async function renderSettings() {
  setScreen('Settings');
  const { subscriptions, editions, photos } = await readAll();
  view().innerHTML = `<section class="card"><h2>Data on this device</h2>
    <p class="muted">${subscriptions.length} subscriptions · ${editions.length} logged months · ${photos.length} photos</p>
    <p class="muted">Backup (export / import) arrives in milestone 4.</p></section>`;
}
