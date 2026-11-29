// Bottom sheet to log one issue month of one subscription:
// received (with date) / lost / skipped, plus an optional theme/note.

import { deleteEdition, getEdition, saveEdition } from '../db.js';
import { isValidDate, monthLabel, todayInZone } from '../dates.js';
import { applyStatus } from '../model.js';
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
  const existing = (await getEdition(sub.id, issueMonth)) ?? null;
  const computed = computeStatus(sub, issueMonth, existing, today);
  const status = existing?.status ?? 'received';
  const receivedDate = existing?.receivedDate ?? today;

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
            (c) => `<label><input type="radio" name="status" value="${c.value}" ${status === c.value ? 'checked' : ''}><span>${c.label}</span></label>`,
          ).join('')}
        </div>
      </fieldset>

      <label class="field" id="date-field">
        <span>Arrived on</span>
        <input type="date" name="receivedDate" value="${esc(receivedDate)}" max="${today}" required>
      </label>

      <label class="field">
        <span id="note-label"></span>
        <input name="note" value="${esc(existing?.note ?? '')}" autocomplete="off" enterkeyhint="done">
      </label>

      <p class="form-errors" role="alert" hidden></p>
      <button type="submit" value="save" class="primary block">Save</button>
      ${
        existing
          ? `<button type="button" class="link-btn" id="clear-btn">Clear entry</button>`
          : ''
      }
    </form>`;
  document.body.append(d);

  const form = d.querySelector('form');
  const dateField = d.querySelector('#date-field');
  const noteLabel = d.querySelector('#note-label');
  const err = d.querySelector('.form-errors');

  const sync = () => {
    const st = form.elements.status.value;
    dateField.hidden = st !== 'received';
    form.elements.receivedDate.required = st === 'received';
    noteLabel.innerHTML = st === 'received' ? 'Theme of the month <i class="opt">optional</i>' : 'Note <i class="opt">optional</i>';
    form.elements.note.placeholder = st === 'received' ? 'e.g. Autumn leaves' : '';
  };
  sync();
  form.addEventListener('change', sync);

  const done = (message) => {
    d.close();
    if (message) toast(message);
    refreshScreen();
  };

  form.addEventListener('submit', async (e) => {
    if (e.submitter?.value !== 'save') return; // close button
    e.preventDefault();
    const st = form.elements.status.value;
    const date = form.elements.receivedDate.value;
    if (st === 'received' && (!isValidDate(date) || date > today)) {
      err.hidden = false;
      err.textContent = 'Choose the day it arrived (not in the future).';
      return;
    }
    const next = applyStatus(existing, { subscriptionId: sub.id, issueMonth }, st, { receivedDate: date });
    next.note = form.elements.note.value.trim();
    try {
      await saveEdition(next);
    } catch (ex) {
      err.hidden = false;
      err.textContent = ex.message;
      return;
    }
    done(st === 'received' ? `${monthLabel(issueMonth)} marked received` : `${monthLabel(issueMonth)} marked ${st}`);
  });

  d.querySelector('#clear-btn')?.addEventListener('click', async () => {
    const hasExtras = existing.note || existing.photoIds.length;
    const ok = await confirmDialog({
      title: 'Clear this entry?',
      body: `The ${monthLabel(issueMonth)} issue goes back to being tracked automatically${
        hasExtras ? ', and its theme/note' + (existing.photoIds.length ? ' and photos are' : ' is') + ' removed' : ''
      }.`,
      confirmLabel: 'Clear',
      danger: true,
    });
    if (!ok) return;
    await deleteEdition(existing.id);
    done('Entry cleared');
  });

  // Tap on the backdrop closes the sheet.
  d.addEventListener('click', (e) => {
    if (e.target === d) d.close();
  });
  d.addEventListener('close', () => d.remove());
  d.showModal();
  d.querySelector('button[value=save]').focus();
}
