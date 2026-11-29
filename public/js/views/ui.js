// Small shared UI helpers. All user text goes through esc() before hitting innerHTML.

import { dateLabel, todayInZone } from '../dates.js';
import { STATUS } from '../status.js';

export const view = () => document.getElementById('view');
export const titleEl = () => document.getElementById('title');
export const actionsEl = () => document.getElementById('topbar-actions');

export function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

export function setScreen(title, actionsHtml = '') {
  titleEl().textContent = title;
  document.title = title === 'Briefkasten' ? title : `${title} · Briefkasten`;
  actionsEl().innerHTML = actionsHtml;
}

export function countryFlag(country) {
  const c = String(country ?? '').trim().toUpperCase();
  if (c === 'UK' || c === 'GB') return '🇬🇧';
  if (c === 'US' || c === 'USA') return '🇺🇸';
  return '🌍';
}

// Omit the year for dates in the current year.
const short = (d) => dateLabel(d, { withYear: d.slice(0, 4) !== todayInZone().slice(0, 4) });

/** Badge for a computed status row from status.js. */
export function statusBadge(r) {
  switch (r.status) {
    case STATUS.RECEIVED:
      return badge('ok', '✅', 'Received', r.receivedDate ? short(r.receivedDate) : '');
    case STATUS.IN_TRANSIT:
      return badge('info', '🚚', 'In transit', `expected by ${short(r.expectedBy)}`);
    case STATUS.UPCOMING:
      return badge('muted', '📭', 'Upcoming', `mailed ~${short(r.mailDate)}`);
    case STATUS.OVERDUE:
      return badge('bad', '⚠️', 'Overdue', `since ${short(r.overdueSince)} · ${r.daysOverdue} ${r.daysOverdue === 1 ? 'day' : 'days'}`);
    case STATUS.LOST:
      return badge('bad', '❌', 'Lost', '');
    case STATUS.SKIPPED:
      return badge('muted', '⏭️', 'Skipped', '');
    default:
      return '';
  }
}

function badge(tone, icon, label, detail) {
  return `<span class="status status-${tone}"><span aria-hidden="true">${icon}</span> <b>${esc(label)}</b>${
    detail ? ` <span class="status-detail">${esc(detail)}</span>` : ''
  }</span>`;
}

export function emptyState(icon, title, text, actionHtml = '') {
  return `<div class="empty"><div class="empty-ico" aria-hidden="true">${icon}</div><h2>${esc(title)}</h2><p class="muted">${esc(
    text,
  )}</p>${actionHtml}</div>`;
}

let toastTimer;
export function toast(message) {
  let el = document.getElementById('toast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'toast';
    el.setAttribute('role', 'status');
    document.body.append(el);
  }
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
}

/**
 * Modal confirm using <dialog>. If `typeToConfirm` is given, the confirm
 * button stays disabled until the user types exactly that text.
 */
export function confirmDialog({ title, body, confirmLabel = 'OK', danger = false, typeToConfirm = null }) {
  return new Promise((resolve) => {
    const d = document.createElement('dialog');
    d.className = 'dialog';
    d.innerHTML = `<form method="dialog">
      <h2>${esc(title)}</h2>
      <p>${esc(body)}</p>
      ${
        typeToConfirm != null
          ? `<label class="field"><span>Type <b>${esc(typeToConfirm)}</b> to confirm</span>
             <input name="confirm" autocomplete="off" autocapitalize="off" spellcheck="false"></label>`
          : ''
      }
      <div class="row end">
        <button value="cancel" type="submit">Cancel</button>
        <button value="ok" type="submit" class="${danger ? 'danger-solid' : 'primary'}" ${typeToConfirm != null ? 'disabled' : ''}>${esc(
          confirmLabel,
        )}</button>
      </div></form>`;
    document.body.append(d);
    const input = d.querySelector('input[name=confirm]');
    const ok = d.querySelector('button[value=ok]');
    if (input) input.addEventListener('input', () => (ok.disabled = input.value.trim() !== String(typeToConfirm).trim()));
    d.addEventListener('close', () => {
      resolve(d.returnValue === 'ok');
      d.remove();
    });
    d.showModal();
    (input ?? ok).focus();
  });
}
