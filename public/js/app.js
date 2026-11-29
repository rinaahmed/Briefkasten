// App bootstrap and hash router.
// Milestone 1: shell + placeholder views. Real views arrive in milestone 2+.

import { openDB, readAll } from './db.js';
import { todayInZone, monthOf } from './dates.js';
import { overdueList } from './status.js';

const view = document.getElementById('view');
const titleEl = document.getElementById('title');

const routes = [
  { re: /^#\/month(?:\/(\d{4}-\d{2}))?$/, tab: 'month', render: renderPlaceholder('Month') },
  { re: /^#\/overdue$/, tab: 'overdue', render: renderPlaceholder('Overdue') },
  { re: /^#\/subs$/, tab: 'subs', render: renderPlaceholder('Letters') },
  { re: /^#\/settings$/, tab: 'settings', render: renderSettingsStub },
];

function renderPlaceholder(name) {
  return () => {
    titleEl.textContent = name;
    view.innerHTML = `<div class="card"><p>${name} view comes in milestone 2.</p>
      <p class="muted">Today (Europe/Vienna): ${todayInZone()} · current month ${monthOf(todayInZone())}</p></div>`;
  };
}

async function renderSettingsStub() {
  titleEl.textContent = 'Settings';
  const { subscriptions, editions, photos } = await readAll();
  view.innerHTML = `<div class="card"><h2>Database</h2>
    <p>IndexedDB is open.</p>
    <p class="muted">${subscriptions.length} subscriptions · ${editions.length} editions · ${photos.length} photos</p></div>`;
}

async function updateOverdueBadge() {
  const { subscriptions, editions } = await readAll();
  const n = overdueList(subscriptions, editions, todayInZone()).length;
  const badge = document.getElementById('overdue-badge');
  badge.hidden = n === 0;
  badge.textContent = String(n);
}

async function route() {
  const hash = location.hash || '#/month';
  const match = routes.find((r) => r.re.test(hash));
  if (!match) {
    location.replace('#/month');
    return;
  }
  for (const a of document.querySelectorAll('.tabbar a')) {
    if (a.dataset.tab === match.tab) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
  try {
    await match.render(...match.re.exec(hash).slice(1));
  } catch (err) {
    console.error(err);
    view.innerHTML = `<div class="card"><p>Something went wrong.</p><pre class="muted">${String(err?.message ?? err)}</pre></div>`;
  }
  updateOverdueBadge().catch(console.error);
}

async function start() {
  try {
    await openDB();
  } catch (err) {
    view.innerHTML = `<div class="card"><p>Could not open local storage (IndexedDB).</p><pre class="muted">${String(err?.message ?? err)}</pre></div>`;
    return;
  }
  window.addEventListener('hashchange', route);
  route();
}

start();
