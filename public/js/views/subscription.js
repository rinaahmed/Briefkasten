import { getEditionsForSubscription, getSubscription, readAll } from '../db.js';
import { formatMonth, monthLabel, monthOf, todayInZone } from '../dates.js';
import { STATUS, computeStatus, editionKey, indexEditions, isActiveInMonth, subscriptionTimeline } from '../status.js';
import { openEditionSheet } from './sheet.js';
import { countryFlag, emptyState, esc, setScreen, view } from './ui.js';

const CELL = {
  [STATUS.RECEIVED]: { icon: '✅', label: 'Received' },
  [STATUS.IN_TRANSIT]: { icon: '🚚', label: 'In transit' },
  [STATUS.UPCOMING]: { icon: '📭', label: 'Upcoming' },
  [STATUS.OVERDUE]: { icon: '⚠️', label: 'Overdue' },
  [STATUS.LOST]: { icon: '❌', label: 'Lost' },
  [STATUS.SKIPPED]: { icon: '⏭️', label: 'Skipped' },
};
const SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Year-by-year grid of month cells, newest year first. */
function monthGrid(sub, editions, today) {
  const idx = indexEditions(editions);
  const years = [Number(sub.startMonth.slice(0, 4)), Number(today.slice(0, 4))];
  if (sub.endMonth) years.push(Number(sub.endMonth.slice(0, 4)));
  for (const e of editions) years.push(Number(e.issueMonth.slice(0, 4)));
  const from = Math.min(...years);
  const to = Math.max(...years);

  let html = '';
  for (let y = to; y >= from; y--) {
    const cells = SHORT.map((name, i) => {
      const m = formatMonth(y, i + 1);
      const ed = idx.get(editionKey(sub.id, m));
      const inRange = isActiveInMonth(sub, m);
      if (!inRange && !ed) return `<span class="cell off" aria-hidden="true"><span>${name}</span></span>`;
      const r = computeStatus(sub, m, ed, today);
      const c = CELL[r.status];
      const title = `${monthLabel(m)}: ${c.label}${ed?.note ? ` – “${ed.note}”` : ''}${ed?.photoIds?.length ? `, ${ed.photoIds.length} photo(s)` : ''}`;
      return `<button type="button" class="cell st-${r.status}${inRange ? '' : ' outside'}${m === monthOf(today) ? ' now' : ''}"
        data-m="${m}" aria-label="${esc(title)}" title="${esc(title)}">
        <span>${name}</span><span aria-hidden="true">${c.icon}</span>${ed?.note || ed?.photoIds?.length ? '<i class="dot" aria-hidden="true"></i>' : ''}
      </button>`;
    }).join('');
    html += `<h3 class="year">${y}</h3><div class="grid">${cells}</div>`;
  }
  const legend = Object.values(CELL).map((c) => `<span>${c.icon} ${c.label}</span>`).join('');
  return `<section class="months"><h2 class="section">Months · tap to log</h2>${html}
    <p class="legend">${legend}<span><i class="dot" aria-hidden="true"></i> theme or photos</span></p></section>`;
}

// ---------- List ("Letters" tab) ----------

export async function renderSubscriptions() {
  const { subscriptions, editions } = await readAll();
  const today = todayInZone();
  setScreen('Letters', `<a class="icon-btn" href="#/subs/new" aria-label="Add subscription">＋</a>`);

  if (subscriptions.length === 0) {
    view().innerHTML = emptyState('✉️', 'No subscriptions yet', 'Add a letter subscription to start tracking it.',
      `<a class="btn primary" href="#/subs/new">Add subscription</a>`);
    return;
  }

  const current = monthOf(today);
  const active = subscriptions.filter((s) => s.endMonth == null || s.endMonth >= current);
  const ended = subscriptions.filter((s) => !(s.endMonth == null || s.endMonth >= current));
  const byName = (a, b) => a.name.localeCompare(b.name);

  const item = (s) => {
    const tl = subscriptionTimeline(s, editions, today);
    const overdue = tl.filter((r) => r.status === STATUS.OVERDUE).length;
    const range = `${monthLabel(s.startMonth, { short: true })} – ${s.endMonth ? monthLabel(s.endMonth, { short: true }) : 'now'}`;
    return `<li><a class="row-card" href="#/sub/${esc(s.id)}">
      <div class="row-main">
        <div class="row-title"><span aria-hidden="true">${countryFlag(s.country)}</span> ${esc(s.name)}</div>
        <div class="row-sub">${esc(range)}${s.sender ? ` · ${esc(s.sender)}` : ''}</div>
      </div>
      <div class="row-side">${overdue ? `<span class="status status-bad"><b>${overdue} overdue</b></span>` : '<span class="chev" aria-hidden="true">›</span>'}</div>
    </a></li>`;
  };

  view().innerHTML = `
    ${active.length ? `<h2 class="section">Active</h2><ul class="list">${active.sort(byName).map(item).join('')}</ul>` : ''}
    ${ended.length ? `<h2 class="section">Ended</h2><ul class="list">${ended.sort(byName).map(item).join('')}</ul>` : ''}`;
}

// ---------- Detail ----------

export async function renderSubscriptionDetail(id) {
  const sub = await getSubscription(id);
  if (!sub) {
    setScreen('Not found');
    view().innerHTML = emptyState('🤷', 'Subscription not found', 'It may have been deleted.', `<a class="btn" href="#/subs">Back to letters</a>`);
    return;
  }
  const editions = await getEditionsForSubscription(id);
  const today = todayInZone();
  const tl = subscriptionTimeline(sub, editions, today);
  const count = (st) => tl.filter((r) => r.status === st).length;

  setScreen(sub.name, `<a class="btn small" href="#/sub/${esc(id)}/edit">Edit</a>`);

  const mail = sub.mailDay == null ? 'Unknown (assumes end of month)' : `Day ${sub.mailDay} of each month`;
  const range = `${monthLabel(sub.startMonth)} – ${sub.endMonth ? monthLabel(sub.endMonth) : 'ongoing'}`;

  view().innerHTML = `
    <a class="back" href="#/subs">‹ Letters</a>
    <section class="card">
      <dl class="facts">
        <div><dt>Country</dt><dd>${countryFlag(sub.country)} ${esc(sub.country)}</dd></div>
        ${sub.sender ? `<div><dt>Sender</dt><dd>${esc(sub.sender)}</dd></div>` : ''}
        <div><dt>Issues</dt><dd>${esc(range)}</dd></div>
        <div><dt>Mailed</dt><dd>${esc(mail)}</dd></div>
        <div><dt>Transit</dt><dd>${esc(sub.transitWeeks)} ${sub.transitWeeks === 1 ? 'week' : 'weeks'}</dd></div>
      </dl>
      ${sub.notes ? `<p class="notes">${esc(sub.notes)}</p>` : ''}
    </section>
    <section class="stats">
      <div><b>${count(STATUS.RECEIVED)}</b><span>received</span></div>
      <div><b>${count(STATUS.IN_TRANSIT) + count(STATUS.UPCOMING)}</b><span>on the way</span></div>
      <div class="${count(STATUS.OVERDUE) ? 'bad' : ''}"><b>${count(STATUS.OVERDUE)}</b><span>overdue</span></div>
      <div><b>${count(STATUS.LOST) + count(STATUS.SKIPPED)}</b><span>lost / skipped</span></div>
    </section>
    ${monthGrid(sub, editions, today)}`;

  view().querySelector('.months').addEventListener('click', (e) => {
    const cell = e.target.closest('[data-m]');
    if (cell) openEditionSheet(sub, cell.dataset.m);
  });
}
