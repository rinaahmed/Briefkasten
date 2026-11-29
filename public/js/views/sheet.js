// Bottom sheet to log one issue month of one subscription:
// received (with date) / lost / skipped, optional theme/note, photos.

import { addPhoto, deleteEdition, getEdition, getPhotosForEdition, removePhoto, saveEdition } from '../db.js';
import { isValidDate, monthLabel, todayInZone } from '../dates.js';
import { applyStatus } from '../model.js';
import { resizeImage } from '../photos.js';
import { computeStatus } from '../status.js';
import { confirmDialog, esc, statusBadge, toast } from './ui.js';

const CHOICES = [
  { value: 'received', label: '✅ Received' },
  { value: 'lost', label: '❌ Lost' },
  { value: 'skipped', label: '⏭️ Skipped' },
];

/** Re-render whatever screen is showing (and the overdue badge). */
export function refreshScreen() {
  window.dispatchEvent(new HashChangeEvent('hashchange'));
}

export async function openEditionSheet(sub, issueMonth) {
  const today = todayInZone();
  let existing = (await getEdition(sub.id, issueMonth)) ?? null;
  let changed = false;
  const objectUrls = [];
  const computed = computeStatus(sub, issueMonth, existing, today);

  const d = document.createElement('dialog');
  d.className = 'sheet';
  d.setAttribute('aria-label', `${sub.name}, ${monthLabel(issueMonth)} issue`);
  d.innerHTML = `
    <form method="dialog" class="sheet-body" novalidate>
      <div class="sheet-grip" aria-hidden="true"></div>
      <header class="sheet-head">
        <div>
          <h2>${esc(monthLabel(issueMonth))} issue</h2>
          <p class="muted">${esc(sub.name)}</p>
        </div>
        <button type="submit" value="cancel" class="icon-btn" aria-label="Close" formnovalidate>✕</button>
      </header>
      <p class="sheet-now">Now: ${statusBadge(computed)}</p>

      <fieldset class="field">
        <legend class="sr-only">Status</legend>
        <div class="segmented">
          ${CHOICES.map(
            (c) => `<label><input type="radio" name="status" value="${c.value}" ${
              (existing?.status ?? 'received') === c.value ? 'checked' : ''
            }><span>${c.label}</span></label>`,
          ).join('')}
        </div>
      </fieldset>

      <label class="field" id="date-field">
        <span>Arrived on</span>
        <input type="date" name="receivedDate" value="${esc(existing?.receivedDate ?? today)}" max="${today}" required>
      </label>

      <label class="field">
        <span id="note-label"></span>
        <input name="note" value="${esc(existing?.note ?? '')}" autocomplete="off" enterkeyhint="done">
      </label>

      <div class="field">
        <span>Photos <i class="opt">optional</i></span>
        <div class="thumbs" id="thumbs"></div>
        <div class="row">
          <label class="btn small file-btn">📷 Take photo<input type="file" accept="image/*" capture="environment" hidden data-photo-input></label>
          <label class="btn small file-btn">🖼️ Choose photos<input type="file" accept="image/*" multiple hidden data-photo-input></label>
        </div>
      </div>

      <p class="form-errors" role="alert" hidden></p>
      <button type="submit" value="save" class="primary block">Save</button>
      <button type="button" class="link-btn" id="clear-btn" ${existing ? '' : 'hidden'}>Clear entry</button>
    </form>`;
  document.body.append(d);

  const form = d.querySelector('form');
  const dateField = d.querySelector('#date-field');
  const noteLabel = d.querySelector('#note-label');
  const err = d.querySelector('.form-errors');
  const thumbs = d.querySelector('#thumbs');
  const showError = (msg) => {
    err.hidden = !msg;
    err.textContent = msg ?? '';
  };

  const sync = () => {
    const st = form.elements.status.value;
    dateField.hidden = st !== 'received';
    noteLabel.innerHTML = st === 'received' ? 'Theme of the month <i class="opt">optional</i>' : 'Note <i class="opt">optional</i>';
    form.elements.note.placeholder = st === 'received' ? 'e.g. Autumn leaves' : '';
  };
  sync();
  form.addEventListener('change', (e) => {
    if (e.target.name === 'status') sync();
  });

  /** Build the edition from the form; returns null (and shows an error) if invalid. */
  const fromForm = () => {
    const st = form.elements.status.value;
    const date = form.elements.receivedDate.value;
    if (st === 'received' && (!isValidDate(date) || date > today)) {
      showError('Choose the day it arrived (not in the future).');
      return null;
    }
    showError(null);
    const next = applyStatus(existing, { subscriptionId: sub.id, issueMonth }, st, { receivedDate: date });
    next.note = form.elements.note.value.trim();
    return next;
  };

  async function renderThumbs() {
    for (const u of objectUrls.splice(0)) URL.revokeObjectURL(u);
    const photos = existing ? await getPhotosForEdition(existing.id) : [];
    const order = new Map((existing?.photoIds ?? []).map((id, i) => [id, i]));
    photos.sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));
    thumbs.innerHTML = photos
      .map((p) => {
        const url = URL.createObjectURL(p.blob);
        objectUrls.push(url);
        return `<button type="button" class="thumb" data-photo="${esc(p.id)}" aria-label="View photo"><img src="${url}" alt="" loading="lazy"></button>`;
      })
      .join('');
    thumbs.hidden = photos.length === 0;
    return photos;
  }
  let photos = await renderThumbs();

  // Adding a photo saves the entry first (a photo means the letter is here).
  for (const input of d.querySelectorAll('[data-photo-input]')) {
    input.addEventListener('change', async () => {
      const files = [...(input.files ?? [])];
      input.value = '';
      if (!files.length) return;
      const next = fromForm();
      if (!next) return;
      try {
        existing = await saveEdition(next);
        changed = true;
        d.querySelector('#clear-btn').hidden = false;
        for (const f of files) {
          const { blob, width, height } = await resizeImage(f);
          await addPhoto({ id: crypto.randomUUID(), editionId: existing.id, blob, width, height, createdAt: new Date().toISOString() });
        }
        existing = await getEdition(sub.id, issueMonth);
        photos = await renderThumbs();
        toast(files.length === 1 ? 'Photo added' : `${files.length} photos added`);
      } catch (ex) {
        showError(`Could not add photo: ${ex.message}`);
      }
    });
  }

  thumbs.addEventListener('click', async (e) => {
    const t = e.target.closest('[data-photo]');
    if (!t) return;
    const p = photos.find((x) => x.id === t.dataset.photo);
    if (!p) return;
    if (await viewPhoto(p)) {
      await removePhoto(p.id);
      changed = true;
      existing = await getEdition(sub.id, issueMonth);
      photos = await renderThumbs();
      toast('Photo deleted');
    }
  });

  const close = (message) => {
    if (message) toast(message);
    changed = true;
    d.close();
  };

  form.addEventListener('submit', async (e) => {
    if (e.submitter?.value !== 'save') return; // close button
    e.preventDefault();
    const next = fromForm();
    if (!next) return;
    try {
      await saveEdition(next);
    } catch (ex) {
      showError(ex.message);
      return;
    }
    close(`${monthLabel(issueMonth)} marked ${next.status}`);
  });

  d.querySelector('#clear-btn').addEventListener('click', async () => {
    const extras = [existing.note ? 'its theme/note' : '', existing.photoIds.length ? `${existing.photoIds.length} photo(s)` : '']
      .filter(Boolean)
      .join(' and ');
    const ok = await confirmDialog({
      title: 'Clear this entry?',
      body: `The ${monthLabel(issueMonth)} issue goes back to being tracked automatically${extras ? `, and ${extras} will be removed` : ''}.`,
      confirmLabel: 'Clear',
      danger: true,
    });
    if (!ok) return;
    await deleteEdition(existing.id);
    close('Entry cleared');
  });

  // Tap on the backdrop closes the sheet.
  d.addEventListener('click', (e) => {
    if (e.target === d) d.close();
  });
  d.addEventListener('close', () => {
    for (const u of objectUrls) URL.revokeObjectURL(u);
    d.remove();
    if (changed) refreshScreen();
  });
  d.showModal();
  d.querySelector('button[value=save]').focus();
}

/** Full-screen photo view. Resolves true if the user chose to delete it. */
function viewPhoto(photo) {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(photo.blob);
    const d = document.createElement('dialog');
    d.className = 'viewer';
    d.innerHTML = `<form method="dialog">
      <img src="${url}" alt="Photo of the letter" width="${photo.width}" height="${photo.height}">
      <div class="viewer-bar">
        <button type="button" class="danger-solid" id="del">Delete photo</button>
        <button type="submit" value="close" class="primary">Close</button>
      </div></form>`;
    document.body.append(d);
    let del = false;
    d.querySelector('#del').addEventListener('click', async () => {
      if (await confirmDialog({ title: 'Delete this photo?', body: 'It will be removed from this device.', confirmLabel: 'Delete', danger: true })) {
        del = true;
        d.close();
      }
    });
    d.addEventListener('click', (e) => {
      if (e.target === d || e.target.tagName === 'IMG') d.close();
    });
    d.addEventListener('close', () => {
      URL.revokeObjectURL(url);
      d.remove();
      resolve(del);
    });
    d.showModal();
  });
}
