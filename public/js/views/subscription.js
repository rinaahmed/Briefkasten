import { getEditionsForSubscription, getSubscription, readAll } from '../db.js';
import { monthLabel, monthOf, todayInZone } from '../dates.js';
import { STATUS, subscriptionTimeline } from '../status.js';
import { countryFlag, emptyState, esc, setScreen, view } from './ui.js';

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
    <section id="grid-slot"><p class="muted">The month grid arrives in milestone 3.</p></section>`;
}
