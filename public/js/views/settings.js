import { clearAll, getMeta, readAll, setMeta } from '../db.js';
import { buildExportFile, deliverFile, importBackup, readBackupFile } from '../backup.js';
import { dateLabel, monthLabel } from '../dates.js';
import { confirmDialog, esc, setScreen, toast, view } from './ui.js';
import { refreshScreen } from './sheet.js';

const fmtBytes = (n) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);

export async function renderSettings() {
  setScreen('Settings');
  const { subscriptions, editions, photos } = await readAll();
  const lastExport = await getMeta('lastExportAt');
  const est = await navigator.storage?.estimate?.().catch(() => null);
  const persisted = await navigator.storage?.persisted?.().catch(() => null);
  const daysSinceExport = lastExport ? Math.floor((Date.now() - Date.parse(lastExport)) / 86_400_000) : null;
  const remind = editions.length > 0 && (daysSinceExport == null || daysSinceExport > 30);

  view().innerHTML = `
    <h2 class="section">Backup</h2>
    <section class="card">
      <p>Your data lives only on this device. Export a backup now and then and keep it in Files, iCloud Drive or email.</p>
      <p class="${remind ? 'warn' : 'muted'}">${
        lastExport ? `Last backup: ${esc(dateLabel(lastExport.slice(0, 10)))}${daysSinceExport > 30 ? ` (${daysSinceExport} days ago)` : ''}.` : 'No backup made yet.'
      }</p>
      <div class="stack">
        <button type="button" class="primary block" id="export-btn">Export backup</button>
        <label class="btn block file-btn">Import backup…
          <input type="file" id="import-input" accept="application/json,.json" hidden>
        </label>
      </div>
    </section>

    <h2 class="section">Storage</h2>
    <section class="card">
      <dl class="facts">
        <div><dt>Contents</dt><dd>${subscriptions.length} subscriptions · ${editions.length} logged months · ${photos.length} photos</dd></div>
        <div><dt>Used</dt><dd>${est?.usage != null ? `${fmtBytes(est.usage)}${est.quota ? ` of ${fmtBytes(est.quota)} available` : ''}` : 'Unknown'}</dd></div>
        <div><dt>Protected</dt><dd>${
          persisted === true
            ? '✅ Yes. The browser will not clear this data on its own.'
            : persisted === false
              ? 'Not yet. The browser may clear data if the device runs low on space.'
              : 'Unknown'
        }</dd></div>
      </dl>
      ${
        persisted === false
          ? `<button type="button" class="block" id="persist-btn" style="margin-top:12px">Ask to protect data</button>
             <p class="hint">On iPhone, adding the app to your Home Screen gives the best protection.</p>`
          : ''
      }
    </section>

    <h2 class="section">Danger zone</h2>
    <section class="card">
      <p><b>Erase all data</b><br><span class="muted">Removes every subscription, logged month and photo from this device.</span></p>
      <button type="button" class="danger" id="erase-btn">Erase all data…</button>
    </section>

    <p class="muted center small">Briefkasten · data stays on this device</p>`;

  document.getElementById('export-btn').addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    btn.textContent = 'Preparing…';
    try {
      const { file } = await buildExportFile();
      const how = await deliverFile(file);
      if (how !== 'cancelled') {
        await setMeta('lastExportAt', new Date().toISOString());
        toast(how === 'shared' ? 'Backup ready' : 'Backup downloaded');
        refreshScreen();
        return;
      }
    } catch (err) {
      toast(`Export failed: ${err.message}`);
    }
    btn.disabled = false;
    btn.textContent = 'Export backup';
  });

  const input = document.getElementById('import-input');
  input.addEventListener('change', async () => {
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    let parsed;
    try {
      parsed = await readBackupFile(file);
    } catch (err) {
      await confirmDialog({ title: 'Cannot import', body: err.message, confirmLabel: 'OK' });
      return;
    }
    const mode = await importPreview(parsed.summary, subscriptions.length + editions.length > 0);
    if (!mode) return;
    try {
      const r = await importBackup(parsed.data, mode);
      toast(`Imported: ${r.subscriptions.length} subscriptions, ${r.editions.length} months, ${r.photos.length} photos`);
    } catch (err) {
      await confirmDialog({ title: 'Import failed', body: `${err.message} Nothing was changed.`, confirmLabel: 'OK' });
    }
    refreshScreen();
  });

  document.getElementById('persist-btn')?.addEventListener('click', async () => {
    const ok = await navigator.storage.persist().catch(() => false);
    toast(ok ? 'Data is now protected' : 'The browser declined. Try adding the app to your Home Screen.');
    refreshScreen();
  });

  document.getElementById('erase-btn').addEventListener('click', async () => {
    const ok = await confirmDialog({
      title: 'Erase all data?',
      body: 'Everything in Briefkasten on this device will be deleted. Export a backup first if you might need it.',
      confirmLabel: 'Erase everything',
      danger: true,
      typeToConfirm: 'erase',
    });
    if (!ok) return;
    await clearAll();
    toast('All data erased');
    refreshScreen();
  });
}

/** Shows what's in the file; resolves to 'replace' | 'merge' | null. */
function importPreview(s, hasLocalData) {
  return new Promise((resolve) => {
    const d = document.createElement('dialog');
    d.className = 'dialog';
    const range = s.firstMonth ? `${monthLabel(s.firstMonth)} – ${monthLabel(s.lastMonth)}` : 'none';
    d.innerHTML = `<form method="dialog">
      <h2>Import backup</h2>
      <dl class="facts small">
        ${s.exportedAt ? `<div><dt>Made on</dt><dd>${esc(dateLabel(s.exportedAt.slice(0, 10)))}</dd></div>` : ''}
        <div><dt>Subscriptions</dt><dd>${s.subscriptions}${s.subscriptionNames.length ? `: ${esc(s.subscriptionNames.join(', '))}` : ''}</dd></div>
        <div><dt>Logged months</dt><dd>${s.editions} (${esc(range)})</dd></div>
        <div><dt>Photos</dt><dd>${s.photos}</dd></div>
      </dl>
      ${
        hasLocalData
          ? `<fieldset class="field"><legend>What should happen to the data already on this device?</legend>
              <label class="choice"><input type="radio" name="mode" value="merge" checked>
                <span><b>Merge</b><br><span class="muted">Keep both. Where the same month exists twice, the more recently changed one wins.</span></span></label>
              <label class="choice"><input type="radio" name="mode" value="replace">
                <span><b>Replace</b><br><span class="muted">Delete what's here and restore exactly the backup.</span></span></label>
            </fieldset>`
          : '<input type="hidden" name="mode" value="replace">'
      }
      <div class="row end">
        <button value="cancel" type="submit">Cancel</button>
        <button value="ok" type="submit" class="primary">Import</button>
      </div></form>`;
    document.body.append(d);
    d.addEventListener('close', () => {
      const f = d.querySelector('form');
      const mode = f.elements.mode.value;
      d.remove();
      if (d.returnValue !== 'ok') return resolve(null);
      if (mode === 'replace' && hasLocalData) {
        confirmDialog({
          title: 'Replace everything?',
          body: 'All data currently on this device will be replaced by the backup.',
          confirmLabel: 'Replace',
          danger: true,
        }).then((ok) => resolve(ok ? 'replace' : null));
      } else resolve(mode);
    });
    d.showModal();
  });
}
