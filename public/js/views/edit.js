import { deleteSubscription, getSubscription, saveSubscription } from '../db.js';
import { isValidMonth, monthLabel, monthOf, todayInZone } from '../dates.js';
import { newSubscription, validateSubscription } from '../model.js';
import { defaultTransitWeeks } from '../status.js';
import { confirmDialog, esc, setScreen, toast, view } from './ui.js';

const PRESET_COUNTRIES = ['UK', 'US'];

export async function renderEdit(id) {
  const isNew = !id;
  const current = monthOf(todayInZone());
  const sub = isNew ? newSubscription({ startMonth: current }) : await getSubscription(id);
  if (!sub) {
    location.replace('#/subs');
    return;
  }
  setScreen(isNew ? 'New subscription' : 'Edit subscription');

  const isPreset = PRESET_COUNTRIES.includes(sub.country);
  const countryChoice = isPreset ? sub.country : 'other';
  const back = isNew ? '#/subs' : `#/sub/${esc(sub.id)}`;

  view().innerHTML = `
    <a class="back" href="${back}">‹ Cancel</a>
    <form id="sub-form" class="form" novalidate>
      <label class="field">
        <span>Name</span>
        <input name="name" required value="${esc(sub.name)}" placeholder="e.g. Sample Letter" autocomplete="off">
      </label>

      <label class="field">
        <span>Sender <i class="opt">optional</i></span>
        <input name="sender" value="${esc(sub.sender)}" autocomplete="off">
      </label>

      <fieldset class="field">
        <legend>Sent from</legend>
        <div class="segmented">
          ${['UK', 'US', 'other']
            .map(
              (c) => `<label><input type="radio" name="countryChoice" value="${c}" ${countryChoice === c ? 'checked' : ''}>
              <span>${c === 'UK' ? '🇬🇧 UK' : c === 'US' ? '🇺🇸 US' : '🌍 Other'}</span></label>`,
            )
            .join('')}
        </div>
        <input name="countryOther" placeholder="Country" value="${isPreset ? '' : esc(sub.country)}" ${isPreset ? 'hidden' : ''} autocomplete="off">
      </fieldset>

      <label class="field">
        <span>First issue</span>
        <input name="startMonth" type="month" required value="${esc(sub.startMonth)}" placeholder="YYYY-MM">
        <small class="hint">The first month you are entitled to.</small>
      </label>

      <div class="field-row">
        <label class="field">
          <span>Mailed on day</span>
          <input name="mailDay" type="number" inputmode="numeric" min="1" max="31" step="1" value="${sub.mailDay ?? ''}" placeholder="Unknown">
          <small class="hint">Leave empty if unknown (end of month is assumed).</small>
        </label>
        <label class="field">
          <span>Transit (weeks)</span>
          <input name="transitWeeks" type="number" inputmode="decimal" min="0" step="0.5" value="${esc(sub.transitWeeks)}">
          <small class="hint" id="transit-hint"></small>
        </label>
      </div>

      <label class="field">
        <span>Notes <i class="opt">optional</i></span>
        <textarea name="notes" rows="3">${esc(sub.notes)}</textarea>
      </label>

      <p class="form-errors" id="form-errors" role="alert" hidden></p>
      <button class="primary block" type="submit">${isNew ? 'Add subscription' : 'Save changes'}</button>
    </form>

    ${
      isNew
        ? ''
        : `<section class="danger-zone">
        <h2 class="section">Manage</h2>
        ${
          sub.endMonth == null
            ? `<div class="card">
                <p><b>End subscription</b><br><span class="muted">Stops tracking after a last issue. History is kept.</span></p>
                <button type="button" id="end-btn">End subscription…</button>
              </div>`
            : `<div class="card">
                <p><b>Ended</b> after the ${esc(monthLabel(sub.endMonth))} issue.</p>
                <button type="button" id="resume-btn">Resume subscription</button>
              </div>`
        }
        <div class="card">
          <p><b>Delete subscription</b><br><span class="muted">Removes it with all logged months, notes and photos. This cannot be undone.</span></p>
          <button type="button" class="danger" id="delete-btn">Delete…</button>
        </div>
      </section>`
    }`;

  const form = document.getElementById('sub-form');
  const transit = form.elements.transitWeeks;
  const other = form.elements.countryOther;
  const hint = document.getElementById('transit-hint');
  // Only auto-fill transit time from the country until the user edits it themselves.
  let transitTouched = !isNew;

  const currentCountry = () => {
    const choice = form.elements.countryChoice.value;
    return choice === 'other' ? other.value.trim() : choice;
  };
  const updateHint = () => {
    const c = currentCountry();
    hint.textContent = `Default${c ? ` for ${c}` : ''}: ${defaultTransitWeeks(c)} weeks.`;
  };
  updateHint();

  form.addEventListener('change', (e) => {
    if (e.target.name === 'countryChoice') {
      other.hidden = e.target.value !== 'other';
      if (!other.hidden) other.focus();
    }
    if (e.target.name === 'countryChoice' || e.target.name === 'countryOther') {
      if (!transitTouched) transit.value = defaultTransitWeeks(currentCountry());
      updateHint();
    }
  });
  other.addEventListener('input', updateHint);
  transit.addEventListener('input', () => (transitTouched = true));

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = form.elements;
    const mailDayRaw = f.mailDay.value.trim();
    const transitRaw = f.transitWeeks.value.trim();
    const next = {
      ...sub,
      name: f.name.value.trim(),
      sender: f.sender.value.trim(),
      country: currentCountry(),
      startMonth: f.startMonth.value.trim(),
      mailDay: mailDayRaw === '' ? null : Number(mailDayRaw),
      transitWeeks: transitRaw === '' ? defaultTransitWeeks(currentCountry()) : Number(transitRaw),
      notes: f.notes.value.trim(),
    };
    const errors = validateSubscription(next);
    const box = document.getElementById('form-errors');
    if (errors.length) {
      box.hidden = false;
      box.textContent = errors.join(' ');
      return;
    }
    const saved = await saveSubscription(next);
    toast(isNew ? 'Subscription added' : 'Saved');
    location.hash = `#/sub/${saved.id}`;
  });

  if (isNew) return;

  document.getElementById('end-btn')?.addEventListener('click', async () => {
    const endMonth = await pickEndMonth(sub, current);
    if (!endMonth) return;
    await saveSubscription({ ...sub, endMonth });
    toast(`Ended after ${monthLabel(endMonth)}`);
    location.hash = `#/sub/${sub.id}`;
  });

  document.getElementById('resume-btn')?.addEventListener('click', async () => {
    await saveSubscription({ ...sub, endMonth: null });
    toast('Subscription resumed');
    location.hash = `#/sub/${sub.id}`;
  });

  document.getElementById('delete-btn').addEventListener('click', async () => {
    const ok = await confirmDialog({
      title: `Delete “${sub.name}”?`,
      body: 'All logged months, notes and photos for this subscription will be removed from this device. Consider exporting a backup first.',
      confirmLabel: 'Delete',
      danger: true,
      typeToConfirm: sub.name,
    });
    if (!ok) return;
    await deleteSubscription(sub.id);
    toast('Subscription deleted');
    location.hash = '#/subs';
  });
}

function pickEndMonth(sub, current) {
  return new Promise((resolve) => {
    const d = document.createElement('dialog');
    d.className = 'dialog';
    const def = current < sub.startMonth ? sub.startMonth : current;
    d.innerHTML = `<form method="dialog">
      <h2>End subscription</h2>
      <label class="field"><span>Last issue you are entitled to</span>
        <input type="month" name="endMonth" value="${def}" min="${esc(sub.startMonth)}" required></label>
      <p class="muted">Months after this are no longer tracked. Everything you logged stays.</p>
      <p class="form-errors" hidden></p>
      <div class="row end">
        <button value="cancel" type="submit" formnovalidate>Cancel</button>
        <button value="ok" type="submit" class="primary">End subscription</button>
      </div></form>`;
    document.body.append(d);
    const input = d.querySelector('input');
    const err = d.querySelector('.form-errors');
    d.querySelector('form').addEventListener('submit', (e) => {
      if (e.submitter?.value !== 'ok') return;
      const v = input.value.trim();
      if (!isValidMonth(v) || v < sub.startMonth) {
        e.preventDefault();
        err.hidden = false;
        err.textContent = 'Choose a month on or after the first issue.';
      }
    });
    d.addEventListener('close', () => {
      resolve(d.returnValue === 'ok' ? input.value.trim() : null);
      d.remove();
    });
    d.showModal();
  });
}
