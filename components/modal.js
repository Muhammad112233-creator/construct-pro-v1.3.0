/* ==========================================================================
   CONSTRUCT PRO — Accessible Modal & Safe Confirmation Dialogs
   ========================================================================== */

import { icon } from './icons.js';
import { escapeHtml } from '../utils/formatters.js';

let activeBackdrop = null;
let keyHandler = null;

export function closeModal() {
  if (!activeBackdrop) return;
  const el = activeBackdrop;
  activeBackdrop = null;
  if (keyHandler) {
    document.removeEventListener('keydown', keyHandler);
    keyHandler = null;
  }
  el.classList.remove('open');
  setTimeout(() => el.remove(), 220);
}

export function openModal({ title, bodyHtml, footerHtml = '', size = 'md', onMount = null, closeOnBackdrop = true } = {}) {
  closeModal();

  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop';
  backdrop.setAttribute('role', 'dialog');
  backdrop.setAttribute('aria-modal', 'true');

  const sizeClass = size === 'lg' ? 'modal-lg' : size === 'sm' ? 'modal-sm' : '';
  backdrop.innerHTML = `
    <div class="modal-dialog ${sizeClass}">
      <div class="modal-header">
        <h2 class="modal-title">${escapeHtml(title || '')}</h2>
        <button type="button" class="btn btn-ghost btn-icon btn-sm" data-modal-close aria-label="Close">
          ${icon('x', 18)}
        </button>
      </div>
      <div class="modal-body">${bodyHtml || ''}</div>
      ${footerHtml ? `<div class="modal-footer">${footerHtml}</div>` : ''}
    </div>
  `;

  document.body.appendChild(backdrop);
  activeBackdrop = backdrop;

  backdrop.querySelectorAll('[data-modal-close]').forEach((btn) => {
    btn.addEventListener('click', closeModal);
  });

  if (closeOnBackdrop) {
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) closeModal();
    });
  }

  keyHandler = (e) => {
    if (e.key === 'Escape') closeModal();
  };
  document.addEventListener('keydown', keyHandler);

  requestAnimationFrame(() => backdrop.classList.add('open'));
  onMount?.(backdrop, closeModal);
  return backdrop;
}

export function confirmDialog({
  title = 'Confirm Action',
  message = 'Are you sure?',
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  danger = true,
  requireText = '',
} = {}) {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (val) => {
      if (settled) return;
      settled = true;
      closeModal();
      resolve(val);
    };

    const bodyHtml = `
      <div style="display:flex;flex-direction:column;gap:14px;">
        <p style="color:var(--text-secondary);font-size:0.93rem;line-height:1.6;">${escapeHtml(message)}</p>
        ${
          requireText
            ? `
          <div class="form-group">
            <label class="form-label">Type <strong>${escapeHtml(requireText)}</strong> to confirm:</label>
            <input type="text" class="form-control" id="confirm-type-input" autocomplete="off" />
          </div>
        `
            : ''
        }
      </div>
    `;

    const footerHtml = `
      <button type="button" class="btn btn-secondary" id="confirm-cancel-btn">${escapeHtml(cancelLabel)}</button>
      <button type="button" class="btn ${danger ? 'btn-danger' : 'btn-primary'}" id="confirm-ok-btn" ${requireText ? 'disabled' : ''}>
        ${escapeHtml(confirmLabel)}
      </button>
    `;

    openModal({
      title,
      bodyHtml,
      footerHtml,
      size: 'sm',
      closeOnBackdrop: false,
      onMount: (modalEl) => {
        const okBtn = modalEl.querySelector('#confirm-ok-btn');
        const cancelBtn = modalEl.querySelector('#confirm-cancel-btn');
        const closeX = modalEl.querySelector('[data-modal-close]');
        const typeInput = modalEl.querySelector('#confirm-type-input');

        if (typeInput) {
          typeInput.addEventListener('input', () => {
            okBtn.disabled = typeInput.value.trim() !== requireText;
          });
        }

        okBtn.addEventListener('click', () => finish(true));
        cancelBtn.addEventListener('click', () => finish(false));
        closeX?.addEventListener('click', () => finish(false));
      },
    });
  });
}
