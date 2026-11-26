/* ==========================================================================
   CONSTRUCT PRO — Toast Notification System (with Undo Action Support)
   ========================================================================== */

import { icon } from './icons.js';
import { escapeHtml } from '../utils/formatters.js';

let container = null;

function ensureContainer() {
  if (!container || !document.body.contains(container)) {
    container = document.createElement('div');
    container.className = 'toast-container';
    container.setAttribute('aria-live', 'polite');
    document.body.appendChild(container);
  }
  return container;
}

export function showToast({
  type = 'info',
  title = '',
  message = '',
  duration = 3800,
  actionLabel = '',
  onAction = null,
} = {}) {
  const wrap = ensureContainer();
  const el = document.createElement('div');
  el.className = `toast ${type}`;

  const iconName = type === 'success' ? 'check' : type === 'warning' || type === 'error' ? 'alert' : 'dashboard';
  const iconColor =
    type === 'success'
      ? 'var(--success-600)'
      : type === 'warning'
      ? 'var(--warning-600)'
      : type === 'error'
      ? 'var(--danger-600)'
      : 'var(--blue-600)';

  el.innerHTML = `
    <span style="color:${iconColor};display:inline-flex;margin-top:2px;">${icon(iconName, 18)}</span>
    <div class="toast-body">
      ${title ? `<div class="toast-title">${escapeHtml(title)}</div>` : ''}
      ${message ? `<div class="toast-message">${escapeHtml(message)}</div>` : ''}
      ${actionLabel && typeof onAction === 'function' ? `<div style="margin-top:8px;"><button type="button" class="btn btn-primary btn-sm" id="toast-action-btn">${icon('restore', 13)} ${escapeHtml(actionLabel)}</button></div>` : ''}
    </div>
    <button type="button" class="btn btn-ghost btn-icon btn-sm" data-dismiss-toast aria-label="Dismiss">${icon('x', 15)}</button>
  `;

  const remove = () => {
    if (!el.isConnected) return;
    el.style.opacity = '0';
    el.style.transform = 'translateY(-6px)';
    el.style.transition = 'opacity 180ms ease, transform 180ms ease';
    setTimeout(() => el.remove(), 190);
  };

  el.querySelector('[data-dismiss-toast]')?.addEventListener('click', remove);
  const actionBtn = el.querySelector('#toast-action-btn');
  if (actionBtn && typeof onAction === 'function') {
    actionBtn.addEventListener('click', async () => {
      actionBtn.disabled = true;
      try {
        await onAction();
      } finally {
        remove();
      }
    });
  }

  wrap.appendChild(el);

  const effectiveDuration = actionLabel ? Math.max(duration, 6500) : duration;
  if (effectiveDuration > 0) {
    setTimeout(remove, effectiveDuration);
  }
}
