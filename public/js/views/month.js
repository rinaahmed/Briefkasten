import { readAll } from '../db.js';
import { addMonths, isValidMonth, monthLabel, monthOf, todayInZone } from '../dates.js';
import { monthView } from '../status.js';
import { countryFlag, emptyState, esc, setScreen, statusBadge, view } from './ui.js';

export async function renderMonth(monthParam) {
  const today = todayInZone();
  const current = monthOf(today);
  const month = isValidMonth(monthParam) ? monthParam : current;
  const { subscriptions, editions } = await readAll();

  setScreen('Briefkasten', `<a class="icon-btn" href="#/subs/new" aria-label="Add subscription">＋</a>`);

  const rows = monthView(subscriptions, editions, month, today);

  const picker = `
    <div class="month-nav">
      <a class="icon-btn" href="#/month/${addMonths(month, -1)}" aria-label="Previous month">‹</a>
      <label class="month-title">
        <span>${esc(monthLabel(month))}</span>
        <input type="month" value="${month}" aria-label="Choose month" id="month-input">
      </label>
      <a class="icon-btn" href="#/month/${addMonths(month, 1)}" aria-label="Next month">›</a>
    </div>
    ${month !== current ? `<p class="center"><a class="link" href="#/month/${current}">Back to ${esc(monthLabel(current))}</a></p>` : ''}`;

  let body;
  if (subscriptions.length === 0) {
    body = emptyState('📬', 'No subscriptions yet', 'Add the letters you subscribe to, and each month will show what has arrived and what is still on its way.',
      `<a class="btn primary" href="#/subs/new">Add subscription</a>`);
  } else if (rows.length === 0) {
    body = emptyState('🗓️', 'Nothing this month', 'None of your subscriptions cover this month.');
  } else {
    body = `<ul class="list">${rows
      .map(
        (r) => `<li><a class="row-card" href="#/sub/${esc(r.subscription.id)}">
          <div class="row-main">
            <div class="row-title"><span aria-hidden="true">${countryFlag(r.subscription.country)}</span> ${esc(r.subscription.name)}</div>
            ${r.edition?.note ? `<div class="row-note">“${esc(r.edition.note)}”</div>` : ''}
          </div>
          <div class="row-side">${statusBadge(r)}</div>
        </a></li>`,
      )
      .join('')}</ul>`;
  }

  view().innerHTML = picker + body;

  const input = document.getElementById('month-input');
  input.addEventListener('change', () => {
    if (isValidMonth(input.value)) location.hash = `#/month/${input.value}`;
  });
}
