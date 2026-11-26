/* ==========================================================================
   CONSTRUCT PRO — Recently Deleted & Restore Manager
   ========================================================================== */

import { icon } from '../components/icons.js';
import { confirmDialog } from '../components/modal.js';
import { showToast } from '../components/toast.js';
import { TrashRepo } from '../database/repositories.js';
import { escapeHtml, formatDateTime } from '../utils/formatters.js';

export function renderTrashPage(container, ctx) {
  const { state, t, lang, refreshData } = ctx;
  const items = state.trash || [];

  const typeLabel = (entityType) => {
    const map = {
      project: t('projects'),
      material: t('materials'),
      worker: t('labour'),
      payment: t('recordPayment'),
      expense: t('dailyExpenses'),
      fee: t('fees'),
      fee_payment: 'Fee Payment',
      attachment: t('receiptsPhotos'),
      supplier: t('suppliers'),
      supplier_bill: 'Vendor Bill',
      supplier_payment: 'Supplier Payout',
      reminder: t('reminders'),
    };
    return map[entityType] || entityType;
  };

  container.innerHTML = `
    <div class="section-stack page-enter">
      <div class="page-header">
        <div>
          <h1 class="page-header-title">${escapeHtml(t('recentlyDeleted'))}</h1>
          <p class="page-header-desc">${escapeHtml(t('recentlyDeletedDesc'))}</p>
        </div>
        <div class="page-header-actions">
          <span class="badge badge-neutral">${items.length} ${escapeHtml(t('recordsCol'))}</span>
          <button type="button" class="btn btn-danger-soft btn-sm" id="trash-empty-btn" ${items.length ? '' : 'disabled'}>
            ${icon('trash', 15)} ${escapeHtml(t('emptyTrash'))}
          </button>
        </div>
      </div>

      ${
        items.length
          ? `
        <div class="table-container">
          <table class="data-table">
            <thead>
              <tr>
                <th>${escapeHtml(t('backupTypeCol'))}</th>
                <th>${escapeHtml(t('detailsCol'))}</th>
                <th>${escapeHtml(t('deletedOn'))}</th>
                <th>${escapeHtml(t('actions'))}</th>
              </tr>
            </thead>
            <tbody>
              ${items.map((item) => `
                <tr>
                  <td><span class="badge badge-blue">${escapeHtml(typeLabel(item.entityType))}</span></td>
                  <td>
                    <div class="fw-700">${escapeHtml(item.title)}</div>
                    <div class="fs-xs text-muted">${escapeHtml(item.subtitle || '')}</div>
                  </td>
                  <td class="fs-sm">${escapeHtml(formatDateTime(item.deletedAt, lang))}</td>
                  <td>
                    <div class="table-actions">
                      <button type="button" class="btn btn-teal btn-sm" data-trash-restore="${escapeHtml(item.id)}">
                        ${icon('restore', 14)} ${escapeHtml(t('restoreItem'))}
                      </button>
                      <button type="button" class="btn btn-danger-soft btn-icon btn-sm" data-trash-purge="${escapeHtml(item.id)}" title="${escapeHtml(t('permanentlyDelete'))}">
                        ${icon('trash', 14)}
                      </button>
                    </div>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      `
          : `
        <div class="empty-state">
          <div class="empty-state-icon">${icon('trash', 28)}</div>
          <h3 class="empty-state-title">${escapeHtml(t('noRecords'))}</h3>
          <p class="empty-state-desc">${escapeHtml(t('recentlyDeletedDesc'))}</p>
        </div>
      `
      }
    </div>
  `;

  container.querySelectorAll('[data-trash-restore]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      btn.disabled = true;
      try {
        const restored = await TrashRepo.restore(btn.dataset.trashRestore);
        showToast({ type: 'success', title: t('restoreItem'), message: restored.title });
        await refreshData();
      } catch (err) {
        showToast({ type: 'error', title: 'Restore Failed', message: err.message });
        btn.disabled = false;
      }
    });
  });

  container.querySelectorAll('[data-trash-purge]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const item = items.find((i) => i.id === btn.dataset.trashPurge);
      if (!item) return;
      const ok = await confirmDialog({
        title: t('confirmDelete'),
        message: `Permanently delete "${item.title}"? This cannot be undone.`,
        confirmLabel: t('permanentlyDelete'),
        cancelLabel: t('cancel'),
      });
      if (!ok) return;
      await TrashRepo.permanentlyDelete(item.id);
      showToast({ type: 'info', title: t('permanentlyDelete'), message: item.title });
      await refreshData();
    });
  });

  container.querySelector('#trash-empty-btn')?.addEventListener('click', async () => {
    const ok = await confirmDialog({
      title: t('emptyTrash'),
      message: `Permanently delete all ${items.length} item(s) in Recently Deleted?`,
      confirmLabel: t('emptyTrash'),
      cancelLabel: t('cancel'),
    });
    if (!ok) return;
    await TrashRepo.emptyTrash();
    showToast({ type: 'info', title: t('emptyTrash') });
    await refreshData();
  });
}
