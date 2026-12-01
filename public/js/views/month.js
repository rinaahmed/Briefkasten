import { readAll } from '../db.js';
import { addMonths, dateLabel, isValidMonth, monthLabel, monthOf, todayInZone } from '../dates.js';
import { arrivalsInMonth, monthView } from '../status.js';
import { openEditionSheet } from './sheet.js';
import { countryFlag, emptyState, esc, setScreen, statusBadge, view } from './ui.js';

/** Theme and photo count under a letter's name. */
function extras(ed) {
  if (!ed) return '';
  const parts = [];
  if (ed.note) parts.push(`“${esc(ed.note)}”`);
  if (ed.photoIds?.length) parts.push(`📷 ${ed.photoIds.length}`);
  return parts.length ? `<div class="row-note">${parts.join(' · ')}</div>` : '';
}

/** Swipe left/right on the list to change month. */
function enableSwipe(el, month, q) {
  let x0 = null;
  let y0 = null;
  el.addEventListener('touchstart', (e) => {
    if (e.touches.length !== 1) return (x0 = null);
    x0 = e.touches[0].clientX;
    y0 = e.touches[0].clientY;
  }, { passive: true });
  el.addEventListener('touchend', (e) => {
    if (x0 == null || document.querySelector('dialog[open]')) return;
    const dx = e.changedTouches[0].clientX - x0;
    const dy = e.changedTouches[0].clientY - y0;
    x0 = null;
    if (Math.abs(dx) < 60 || Math.abs(dx) < 2 * Math.abs(dy)) return; // not a clear horizontal swipe
    location.hash = `#/month/${addMonths(month, dx < 0 ? 1 : -1)}${q}`;
  }, { passive: true });
}

export async function renderMonth(monthParam, query) {
  const today = todayInZone();
  const current = monthOf(today);
  const month = isValidMonth(monthParam) ? monthParam : current;
  const byArrival = query?.get('by') === 'arrival';
  const q = byArrival ? '?by=arrival' : '';
  const { subscriptions, editions } = await readAll();

  setScreen('Briefkasten', `<a class="icon-btn" href="#/subs/new" aria-label="Add subscription">＋</a>`);

  const header = `
    <div class="month-nav">
      <a class="nav-arrow prev" href="#/month/${addMonths(month, -1)}${q}" aria-label="Previous month">‹</a>
      <label class="month-title">
        <span>${esc(monthLabel(month))}</span><span class="caret" aria-hidden="true">▾</span>
        <input type="month" value="${month}" aria-label="Choose month" id="month-input">
      </label>
      <a class="nav-arrow next" href="#/month/${addMonths(month, 1)}${q}" aria-label="Next month">›</a>
    </div>
    <div class="segmented two" role="tablist" aria-label="Group letters by">
      <a role="tab" href="#/month/${month}" aria-selected="${!byArrival}"><span>By issue month</span></a>
      <a role="tab" href="#/month/${month}?by=arrival" aria-selected="${byArrival}"><span>By arrival date</span></a>
    </div>
    ${month !== current ? `<p class="center"><a class="link" href="#/month/${current}${q}">Back to ${esc(monthLabel(current))}</a></p>` : ''}`;

  let rows = [];
  let body;
  if (subscriptions.length === 0) {
    body = emptyState('📬', 'No subscriptions yet', 'Add the letters you subscribe to, and each month will show what has arrived and what is still on its way.',
      `<a class="btn primary" href="#/subs/new">Add subscription</a>`);
  } else if (byArrival) {
    rows = arrivalsInMonth(subscriptions, editions, month).map((r) => ({ ...r, issueMonth: r.edition.issueMonth }));
    body = rows.length
      ? `<p class="muted">${rows.length} ${rows.length === 1 ? 'letter' : 'letters'} arrived in ${esc(monthLabel(month))}.</p>
         <ul class="list">${rows
           .map(
             (r, i) => `<li><button type="button" class="row-card" data-i="${i}">
               <div class="row-main">
                 <div class="row-title"><span aria-hidden="true">${countryFlag(r.subscription.country)}</span> ${esc(r.subscription.name)}</div>
                 <div class="row-sub">${esc(monthLabel(r.issueMonth))} issue</div>
                 ${extras(r.edition)}
               </div>
               <div class="row-side"><span class="status status-ok"><b>${esc(dateLabel(r.edition.receivedDate, { withYear: false }))}</b></span></div>
             </button></li>`,
           )
           .join('')}</ul>`
      : emptyState('📭', 'Nothing arrived', `No letters were logged as arriving in ${monthLabel(month)}.`);
  } else {
    rows = monthView(subscriptions, editions, month, today);
    body = rows.length
      ? `<ul class="list">${rows
          .map(
            (r, i) => `<li><button type="button" class="row-card" data-i="${i}">
              <div class="row-main">
                <div class="row-title"><span aria-hidden="true">${countryFlag(r.subscription.country)}</span> ${esc(r.subscription.name)}</div>
                ${extras(r.edition)}
              </div>
              <div class="row-side">${statusBadge(r)}</div>
            </button></li>`,
          )
          .join('')}</ul>`
      : emptyState('🗓️', 'Nothing this month', 'None of your subscriptions cover this month.');
  }

  view().innerHTML = `${header}<div class="month-body">${body}</div>`;
  enableSwipe(view().querySelector('.month-body'), month, q);

  view().querySelector('.list')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-i]');
    if (!btn) return;
    const r = rows[Number(btn.dataset.i)];
    openEditionSheet(r.subscription, r.issueMonth);
  });

  const input = document.getElementById('month-input');
  input.addEventListener('change', () => {
    if (isValidMonth(input.value)) location.hash = `#/month/${input.value}${q}`;
  });
}
