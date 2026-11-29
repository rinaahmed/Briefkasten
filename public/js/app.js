// App bootstrap and hash router.

import { openDB, readAll } from './db.js';
import { todayInZone } from './dates.js';
import { overdueList } from './status.js';
import { renderMonth } from './views/month.js';
import { renderOverdue } from './views/overdue.js';
import { renderSubscriptions, renderSubscriptionDetail } from './views/subscription.js';
import { renderEdit } from './views/edit.js';
import { renderSettings } from './views/settings.js';
import { esc, view } from './views/ui.js';

// Each route: pattern on the hash path (query string removed), tab to highlight, renderer.
const routes = [
  { re: /^#\/month(?:\/(\d{4}-\d{2}))?$/, tab: 'month', render: (m, q) => renderMonth(m, q) },
  { re: /^#\/overdue$/, tab: 'overdue', render: () => renderOverdue() },
  { re: /^#\/subs$/, tab: 'subs', render: () => renderSubscriptions() },
  { re: /^#\/subs\/new$/, tab: 'subs', render: () => renderEdit(null) },
  { re: /^#\/sub\/([\w-]+)\/edit$/, tab: 'subs', render: (id) => renderEdit(id) },
  { re: /^#\/sub\/([\w-]+)$/, tab: 'subs', render: (id, q) => renderSubscriptionDetail(id, q) },
  { re: /^#\/settings$/, tab: 'settings', render: () => renderSettings() },
];

export async function updateOverdueBadge() {
  const { subscriptions, editions } = await readAll();
  const n = overdueList(subscriptions, editions, todayInZone()).length;
  const badge = document.getElementById('overdue-badge');
  badge.hidden = n === 0;
  badge.textContent = n > 99 ? '99+' : String(n);
  badge.setAttribute('aria-label', `${n} overdue`);
}

async function route() {
  const [path, query = ''] = (location.hash || '#/month').split('?');
  const match = routes.find((r) => r.re.test(path));
  if (!match) {
    location.replace('#/month');
    return;
  }
  for (const a of document.querySelectorAll('.tabbar a')) {
    if (a.dataset.tab === match.tab) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
  try {
    await match.render(...match.re.exec(path).slice(1), new URLSearchParams(query));
    window.scrollTo(0, 0);
  } catch (err) {
    console.error(err);
    view().innerHTML = `<div class="card"><p>Something went wrong.</p><pre class="muted">${esc(err?.message ?? err)}</pre></div>`;
  }
  updateOverdueBadge().catch(console.error);
}

async function start() {
  try {
    await openDB();
  } catch (err) {
    view().innerHTML = `<div class="card"><p>Could not open local storage (IndexedDB).</p><pre class="muted">${esc(err?.message ?? err)}</pre></div>`;
    return;
  }
  window.addEventListener('hashchange', route);
  // When the app returns to the foreground on a new day, recompute (but never while a form is open).
  let lastDay = todayInZone();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || todayInZone() === lastDay) return;
    lastDay = todayInZone();
    if (!document.querySelector('form.form')) route();
    else updateOverdueBadge().catch(console.error);
  });
  route();
}

start();

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(console.error));
}

// Ask the browser not to evict our data under storage pressure (best effort).
navigator.storage?.persist?.().catch(() => {});
