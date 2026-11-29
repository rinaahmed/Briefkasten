import { readAll } from '../db.js';
import { monthLabel, todayInZone } from '../dates.js';
import { overdueList } from '../status.js';
import { openEditionSheet } from './sheet.js';
import { countryFlag, emptyState, esc, setScreen, statusBadge, view } from './ui.js';

export async function renderOverdue() {
  const { subscriptions, editions } = await readAll();
  const rows = overdueList(subscriptions, editions, todayInZone());
  setScreen('Overdue');

  if (rows.length === 0) {
    view().innerHTML = emptyState('🎉', 'Nothing overdue', 'Every letter is either here or still within its expected transit time.');
    return;
  }

  view().innerHTML = `
    <p class="muted">${rows.length} ${rows.length === 1 ? 'letter is' : 'letters are'} past the expected arrival date, oldest first. Tap one to log it.</p>
    <ul class="list">${rows
      .map(
        (r, i) => `<li><button type="button" class="row-card" data-i="${i}">
          <div class="row-main">
            <div class="row-title"><span aria-hidden="true">${countryFlag(r.subscription.country)}</span> ${esc(r.subscription.name)}</div>
            <div class="row-sub">${esc(monthLabel(r.issueMonth))} issue</div>
          </div>
          <div class="row-side">${statusBadge(r)}</div>
        </button></li>`,
      )
      .join('')}</ul>`;

  view().querySelector('.list').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-i]');
    if (!btn) return;
    const r = rows[Number(btn.dataset.i)];
    openEditionSheet(r.subscription, r.issueMonth);
  });
}
