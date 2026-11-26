/* ==========================================================================
   CONSTRUCT PRO — Activity Audit Trail (Creations, Edits, Deletes, Restores)
   ========================================================================== */

import { icon } from '../components/icons.js';
import { openModal } from '../components/modal.js';
import { escapeHtml, formatDateTime } from '../utils/formatters.js';
import { printStructuredSheet } from '../reports/print-view.js';

export function renderAuditTrail(container, ctx) {
  const { state, t } = ctx;
  let actionFilter = 'all';
  let typeFilter = 'all';
  let search = '';

  const actionBadgeClass = (action) => {
    if (action === 'create' || action === 'import') return 'badge-success';
    if (action === 'update') return 'badge-blue';
    if (action === 'delete') return 'badge-danger';
    if (action === 'restore') return 'badge-warning';
    if (action === 'archive') return 'badge-neutral';
    return 'badge-neutral';
  };

  const render = () => {
    const logs = (state.audit_log || []).filter((log) => {
      if (actionFilter !== 'all' && log.action !== actionFilter) return false;
      if (typeFilter !== 'all' && log.entityType !== typeFilter) return false;
      if (search) {
        const hay = `${log.title || ''} ${log.entityType || ''} ${log.action || ''}`.toLowerCase();
        if (!hay.includes(search.toLowerCase())) return false;
      }
      return true;
    });

    container.innerHTML = `
      <div class="section-stack page-enter">
        <div class="page-header">
          <div>
            <h1 class="page-header-title">${escapeHtml(t('auditTrail'))}</h1>
            <p class="page-header-desc">${escapeHtml(t('auditTrailDesc'))}</p>
          </div>
          <div class="page-header-actions">
            <button type="button" class="btn btn-secondary" id="aud-print-btn">${icon('printer', 15)} ${escapeHtml(t('printDocument'))}</button>
          </div>
        </div>

        <div class="toolbar">
          <div class="toolbar-group">
            <div class="search-box">
              ${icon('search', 16)}
              <input type="search" id="aud-search" class="form-control" placeholder="Search title, ref #, or entity..." value="${escapeHtml(search)}" />
            </div>
            <select id="aud-action" class="form-control filter-select">
              <option value="all">All Actions</option>
              <option value="create" ${actionFilter === 'create' ? 'selected' : ''}>Create</option>
              <option value="update" ${actionFilter === 'update' ? 'selected' : ''}>Update / Edit</option>
              <option value="delete" ${actionFilter === 'delete' ? 'selected' : ''}>Delete</option>
              <option value="restore" ${actionFilter === 'restore' ? 'selected' : ''}>Restore</option>
              <option value="archive" ${actionFilter === 'archive' ? 'selected' : ''}>Archive</option>
              <option value="import" ${actionFilter === 'import' ? 'selected' : ''}>Import</option>
            </select>
            <select id="aud-type" class="form-control filter-select">
              <option value="all">All Record Types</option>
              <option value="project" ${typeFilter === 'project' ? 'selected' : ''}>Project</option>
              <option value="material" ${typeFilter === 'material' ? 'selected' : ''}>Material</option>
              <option value="worker" ${typeFilter === 'worker' ? 'selected' : ''}>Worker</option>
              <option value="payment" ${typeFilter === 'payment' ? 'selected' : ''}>Labour Payment</option>
              <option value="expense" ${typeFilter === 'expense' ? 'selected' : ''}>Daily Expense</option>
              <option value="fee" ${typeFilter === 'fee' ? 'selected' : ''}>Fee / Approval</option>
              <option value="fee_payment" ${typeFilter === 'fee_payment' ? 'selected' : ''}>Fee Payment</option>
              <option value="supplier" ${typeFilter === 'supplier' ? 'selected' : ''}>Supplier / Contractor</option>
              <option value="supplier_bill" ${typeFilter === 'supplier_bill' ? 'selected' : ''}>Vendor Bill</option>
              <option value="supplier_payment" ${typeFilter === 'supplier_payment' ? 'selected' : ''}>Supplier Payout</option>
              <option value="reminder" ${typeFilter === 'reminder' ? 'selected' : ''}>Reminder</option>
              <option value="attachment" ${typeFilter === 'attachment' ? 'selected' : ''}>Receipt / Photo</option>
            </select>
          </div>
        </div>

        <div class="table-container">
          ${
            logs.length === 0
              ? `<div class="empty-state" style="padding:36px;">
                  <div class="empty-state-icon">${icon('history', 28)}</div>
                  <h3 class="empty-state-title">No activity recorded yet</h3>
                  <p class="empty-state-desc">Every new record, edit, soft-delete, archive, import, or restore is logged here automatically with timestamps.</p>
                </div>`
              : `<table class="data-table">
                    <thead>
                      <tr>
                        <th>Timestamp</th>
                        <th>Action</th>
                        <th>Record Type</th>
                        <th>Summary / Reference</th>
                        <th>Changes</th>
                      </tr>
                    </thead>
                    <tbody>
                      ${logs
                        .slice(0, 150)
                        .map(
                          (log) => `
                        <tr>
                          <td>${escapeHtml(formatDateTime(log.timestamp))}</td>
                          <td><span class="badge ${actionBadgeClass(log.action)}">${escapeHtml(String(log.action || '').toUpperCase())}</span></td>
                          <td><span class="badge badge-neutral">${escapeHtml(log.entityType)}</span></td>
                          <td class="fw-600">${escapeHtml(log.title || log.entityId || '—')}</td>
                          <td>
                            ${
                              log.previousValues || log.updatedValues
                                ? `<button type="button" class="btn btn-secondary btn-sm aud-diff-btn" data-id="${log.id}">${icon('eye', 14)} Compare Values</button>`
                                : '—'
                            }
                          </td>
                        </tr>
                      `
                        )
                        .join('')}
                    </tbody>
                  </table>`
            }
        </div>
      </div>
    `;

    container.querySelector('#aud-search')?.addEventListener('input', (e) => {
      search = e.target.value;
      render();
      const inp = container.querySelector('#aud-search');
      if (inp) {
        inp.focus();
        inp.setSelectionRange(search.length, search.length);
      }
    });
    container.querySelector('#aud-action')?.addEventListener('change', (e) => {
      actionFilter = e.target.value;
      render();
    });
    container.querySelector('#aud-type')?.addEventListener('change', (e) => {
      typeFilter = e.target.value;
      render();
    });

    container.querySelector('#aud-print-btn')?.addEventListener('click', () => {
      printStructuredSheet({
        title: t('auditTrail'),
        subtitle: `Activity Log (${logs.length} entries)`,
        tableHeaders: ['Timestamp', 'Action', 'Type', 'Summary'],
        tableRows: logs.slice(0, 120).map((l) => [formatDateTime(l.timestamp), l.action.toUpperCase(), l.entityType, l.title || '—']),
      });
    });

    container.querySelectorAll('.aud-diff-btn').forEach((b) => {
      b.addEventListener('click', () => {
        const entry = logs.find((x) => x.id === b.dataset.id);
        if (entry) openAuditDiffModal(entry);
      });
    });
  };

  render();
}

function openAuditDiffModal(entry) {
  const prev = entry.previousValues || {};
  const next = entry.updatedValues || {};
  const keys = Array.from(new Set([...Object.keys(prev), ...Object.keys(next)])).filter(
    (k) => !['createdAt', 'updatedAt', 'idempotencyKey'].includes(k)
  );

  const fmtVal = (v) => {
    if (v === undefined || v === null || v === '') return '—';
    if (typeof v === 'object') return JSON.stringify(v);
    return String(v);
  };

  openModal({
    title: `Audit Details — ${entry.title || entry.entityType}`,
    size: 'lg',
    bodyHtml: `
      <div style="margin-bottom:10px;" class="fs-sm text-muted">
        <strong>Action:</strong> ${escapeHtml(entry.action.toUpperCase())} ·
        <strong>Type:</strong> ${escapeHtml(entry.entityType)} ·
        <strong>Timestamp:</strong> ${escapeHtml(formatDateTime(entry.timestamp))}
      </div>
      <div class="table-container">
        <table class="data-table">
          <thead>
            <tr><th>Field</th><th>Previous Value</th><th>Updated Value</th></tr>
          </thead>
          <tbody>
            ${keys
              .map((k) => {
                const pStr = fmtVal(prev[k]);
                const nStr = fmtVal(next[k]);
                const changed = entry.action === 'update' && pStr !== nStr;
                return `
                  <tr style="${changed ? 'background:rgba(245,158,11,0.12);' : ''}">
                    <td class="fw-700">${escapeHtml(k)}</td>
                    <td class="fs-xs">${escapeHtml(pStr)}</td>
                    <td class="fs-xs ${changed ? 'fw-700 text-warning' : ''}">${escapeHtml(nStr)}</td>
                  </tr>
                `;
              })
              .join('')}
          </tbody>
        </table>
      </div>
    `,
    footerHtml: `<button type="button" class="btn btn-primary" id="aud-close">Close</button>`,
    onMount: (backdrop, closeModal) => {
      backdrop.querySelector('#aud-close')?.addEventListener('click', closeModal);
    },
  });
}
