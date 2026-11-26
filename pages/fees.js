/* ==========================================================================
   CONSTRUCT PRO — Fees, Approvals & Documentation Expenses Module
   Strictly project-isolated storage, payments, deposits, attachments & print
   ========================================================================== */

import { icon } from '../components/icons.js';
import { openModal, confirmDialog } from '../components/modal.js';
import { showToast } from '../components/toast.js';
import { mountMultiAttachmentUploader, openLightbox } from '../components/file-preview.js';
import { FeesRepo, FeePaymentsRepo, TrashRepo, SettingsRepo } from '../database/repositories.js';
import { validateFee, validateFeePayment, findPotentialDuplicates } from '../utils/validators.js';
import { computeFeeFinance } from '../utils/finance.js';
import { escapeHtml, formatDate, formatDateTime, formatPKR, roundMoney, todayISO } from '../utils/formatters.js';
import {
  getCustomConfig,
  resolveConfigLabel,
  renderCustomFieldsSection,
  bindCustomFieldsEditor,
} from '../utils/config-helper.js';
import { printFeeVoucher, printStructuredSheet } from '../reports/print-view.js';

function getAuthorityLabel(fee, state, t) {
  if (fee.authority === 'other' && fee.customAuthorityName) {
    return fee.customAuthorityName;
  }
  return resolveConfigLabel(state, 'feeAuthorities', fee.authority || 'other', t);
}

function getDepositLabel(depositType, t) {
  if (depositType === 'refundable') return t('depositRefundable');
  if (depositType === 'refunded') return t('depositRefunded');
  return t('depositNonRefundable');
}

function getStatusBadge(status, t) {
  if (status === 'paid') return `<span class="badge badge-success">${escapeHtml(t('statusPaid'))}</span>`;
  if (status === 'partial') return `<span class="badge badge-warning">${escapeHtml(t('statusPartial'))}</span>`;
  return `<span class="badge badge-danger">${escapeHtml(t('statusPending'))}</span>`;
}

function getDepositBadge(depositType, t) {
  if (depositType === 'refundable') return `<span class="badge badge-blue">${escapeHtml(t('depositRefundable'))}</span>`;
  if (depositType === 'refunded') return `<span class="badge badge-teal">${escapeHtml(t('depositRefunded'))}</span>`;
  return '';
}

export function openQuickFeeConfigModal({ state, t, onSaved } = {}) {
  const cfg = getCustomConfig(state);
  const bodyHtml = `
    <div style="display:flex;flex-direction:column;gap:14px;">
      <form id="quick-fee-cat-form" style="display:flex;gap:8px;align-items:flex-end;">
        <div class="form-group" style="flex:1;">
          <label class="form-label">Add Custom Fee Category</label>
          <input type="text" name="label" class="form-control" placeholder="e.g. Society Possession Fee / Gas Meter NOC" required />
        </div>
        <button type="submit" class="btn btn-primary btn-sm">${icon('plus', 14)} Add Category</button>
      </form>
      <div class="fs-xs text-muted">Existing categories (${cfg.feeCategories.length}): ${cfg.feeCategories.map((c) => escapeHtml(resolveConfigLabel(state, 'feeCategories', c.id, t))).join(', ')}</div>

      <hr style="border:none;border-top:1px solid var(--border-color);" />

      <form id="quick-fee-auth-form" style="display:flex;gap:8px;align-items:flex-end;">
        <div class="form-group" style="flex:1;">
          <label class="form-label">Add Custom Authority / Department</label>
          <input type="text" name="label" class="form-control" placeholder="e.g. Bahria Town / RUDA / WASA / LESCO" required />
        </div>
        <button type="submit" class="btn btn-teal btn-sm">${icon('plus', 14)} Add Authority</button>
      </form>
      <div class="fs-xs text-muted">Existing authorities (${cfg.feeAuthorities.length}): ${cfg.feeAuthorities.map((a) => escapeHtml(resolveConfigLabel(state, 'feeAuthorities', a.id, t))).join(', ')}</div>
    </div>
  `;

  openModal({
    title: t('quickAddFeeConfig'),
    bodyHtml,
    footerHtml: `<button type="button" class="btn btn-secondary" data-modal-close>${escapeHtml(t('close'))}</button>`,
    onMount: (modalEl, close) => {
      modalEl.querySelector('#quick-fee-cat-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const label = String(new FormData(e.target).get('label') || '').trim();
        if (!label) return;
        const id = label.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || `custom_fee_${Date.now()}`;
        const latest = getCustomConfig(state);
        if (latest.feeCategories.some((x) => x.id === id || x.label.toLowerCase() === label.toLowerCase())) {
          showToast({ type: 'warning', title: 'Already exists', message: label });
          return;
        }
        latest.feeCategories.push({ id, label, builtIn: false });
        await SettingsRepo.set('customConfig', latest);
        if (state?.settings) state.settings.customConfig = latest;
        showToast({ type: 'success', title: 'Custom category added', message: label });
        close();
        await onSaved?.();
      });

      modalEl.querySelector('#quick-fee-auth-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const label = String(new FormData(e.target).get('label') || '').trim();
        if (!label) return;
        const id = label.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || `custom_auth_${Date.now()}`;
        const latest = getCustomConfig(state);
        if (latest.feeAuthorities.some((x) => x.id === id || x.label.toLowerCase() === label.toLowerCase())) {
          showToast({ type: 'warning', title: 'Already exists', message: label });
          return;
        }
        latest.feeAuthorities.push({ id, label, builtIn: false });
        await SettingsRepo.set('customConfig', latest);
        if (state?.settings) state.settings.customConfig = latest;
        showToast({ type: 'success', title: 'Custom authority added', message: label });
        close();
        await onSaved?.();
      });
    },
  });
}

export function openFeePaymentModal({ fee, state, t, onSaved } = {}) {
  if (!fee) return;
  const project = (state.projects || []).find((p) => p.id === fee.projectId);
  const projectPayments = (state.fee_payments || []).filter((fp) => fp.projectId === fee.projectId);
  const fin = computeFeeFinance(fee, projectPayments);

  const bodyHtml = `
    <div style="background:var(--bg-muted);border-radius:var(--radius-md);padding:12px;margin-bottom:14px;">
      <div class="fw-700">${escapeHtml(fee.description)}</div>
      <div class="fs-xs text-muted">${escapeHtml(project ? `${project.houseNumber} — ${project.name}` : '')} · ${escapeHtml(getAuthorityLabel(fee, state, t))}</div>
      <div style="display:flex;gap:14px;flex-wrap:wrap;margin-top:8px;font-size:0.85rem;">
        <span>${escapeHtml(t('feeAmount'))}: <strong class="num">${escapeHtml(formatPKR(fin.totalAmount))}</strong></span>
        <span style="color:var(--teal-700);">${escapeHtml(t('paidAmount'))}: <strong class="num">${escapeHtml(formatPKR(fin.paidAmount))}</strong></span>
        <span style="color:var(--danger-600);">${escapeHtml(t('remainingBalance'))}: <strong class="num">${escapeHtml(formatPKR(fin.remainingBalance))}</strong></span>
      </div>
    </div>
    <form id="fee-pay-form" class="form-grid" novalidate>
      <div class="form-group">
        <label class="form-label">${escapeHtml(t('amount'))} (PKR) <span class="req">*</span></label>
        <input type="number" name="amount" class="form-control" min="1" max="${fin.remainingBalance > 0 ? fin.remainingBalance : fin.totalAmount}" step="any" value="${fin.remainingBalance > 0 ? fin.remainingBalance : ''}" required />
      </div>
      <div class="form-group">
        <label class="form-label">${escapeHtml(t('paymentDate'))} <span class="req">*</span></label>
        <input type="date" name="paymentDate" class="form-control" value="${escapeHtml(todayISO())}" required />
      </div>
      <div class="form-group">
        <label class="form-label">${escapeHtml(t('paymentMethod'))}</label>
        <select name="paymentMethod" class="form-control">
          ${getCustomConfig(state).paymentMethods.map((m) => `<option value="${escapeHtml(m.id)}" ${(fee.paymentMethod || 'cash') === m.id ? 'selected' : ''}>${escapeHtml(resolveConfigLabel(state, 'paymentMethods', m.id, t))}</option>`).join('')}
        </select>
      </div>
      <div class="form-group">
        <label class="form-label">${escapeHtml(t('paidToDepartment'))}</label>
        <input type="text" name="paidTo" class="form-control" value="${escapeHtml(fee.paidTo || getAuthorityLabel(fee, state, t))}" />
      </div>
      <div class="form-group form-span-2">
        <label class="form-label">${escapeHtml(t('challanNumber'))}</label>
        <input type="text" name="challanNumber" class="form-control" value="${escapeHtml(fee.challanNumber || '')}" placeholder="Receipt / Challan / Pay Order #" />
      </div>
      <div class="form-group form-span-2">
        <label class="form-label">${escapeHtml(t('notes'))}</label>
        <textarea name="notes" class="form-control" rows="2" placeholder="Installment / tranche note..."></textarea>
      </div>
    </form>
  `;

  openModal({
    title: t('recordFeePayment'),
    bodyHtml,
    footerHtml: `
      <button type="button" class="btn btn-secondary" data-modal-close>${escapeHtml(t('cancel'))}</button>
      <button type="submit" form="fee-pay-form" class="btn btn-primary" id="save-fee-pay-btn">${icon('check', 16)} ${escapeHtml(t('save'))}</button>
    `,
    onMount: (modalEl, close) => {
      const form = modalEl.querySelector('#fee-pay-form');
      const saveBtn = modalEl.querySelector('#save-fee-pay-btn');
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(form);
        const payload = {
          feeId: fee.id,
          projectId: fee.projectId,
          amount: Number(fd.get('amount')),
          paymentDate: fd.get('paymentDate'),
          paymentMethod: fd.get('paymentMethod'),
          paidTo: fd.get('paidTo'),
          challanNumber: fd.get('challanNumber'),
          notes: fd.get('notes'),
        };
        const check = validateFeePayment(payload, fin.remainingBalance > 0 ? fin.remainingBalance : null);
        if (!check.valid) {
          showToast({ type: 'error', title: 'Validation Error', message: check.errors[0] });
          return;
        }
        const dupes = findPotentialDuplicates('fee_payment', payload, state);
        if (dupes.length > 0) {
          const proceed = await confirmDialog({
            title: t('duplicateDetected'),
            message: `A matching payment already exists (${dupes[0].label}). Save anyway?`,
            confirmLabel: 'Save Anyway',
            cancelLabel: t('cancel'),
          });
          if (!proceed) return;
        }
        saveBtn.disabled = true;
        try {
          await FeePaymentsRepo.save(payload);
          close();
          showToast({ type: 'success', title: 'Fee payment recorded', message: formatPKR(payload.amount) });
          await onSaved?.();
        } catch (err) {
          showToast({ type: 'error', title: 'Save Failed', message: err.message });
        } finally {
          saveBtn.disabled = false;
        }
      });
    },
  });
}

export function openFeeDetailModal({ feeId, state, lang, t, onChanged } = {}) {
  const fee = (state.fees || []).find((f) => f.id === feeId);
  if (!fee) return;
  const project = (state.projects || []).find((p) => p.id === fee.projectId);
  const projectPayments = (state.fee_payments || [])
    .filter((fp) => fp.feeId === fee.id && fp.projectId === fee.projectId)
    .sort((a, b) => (b.paymentDate || '').localeCompare(a.paymentDate || ''));
  const fin = computeFeeFinance(fee, projectPayments);

  const attIds = Array.from(new Set([...(fee.attachmentIds || []), ...(fee.attachmentId ? [fee.attachmentId] : [])]));
  const attachments = attIds.map((id) => (state.attachments || []).find((a) => a.id === id)).filter(Boolean);

  const authLabel = getAuthorityLabel(fee, state, t);
  const catLabel = resolveConfigLabel(state, 'feeCategories', fee.category, t);
  const depLabel = getDepositLabel(fee.depositType, t);

  const bodyHtml = `
    <div style="display:flex;flex-direction:column;gap:14px;">
      <div style="display:flex;justify-content:space-between;align-items:flex-start;flex-wrap:wrap;gap:8px;">
        <div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:4px;">
            <span class="badge badge-neutral">${escapeHtml(fee.refNo || fee.id)}</span>
            ${getStatusBadge(fin.paymentStatus, t)}
            ${getDepositBadge(fee.depositType, t)}
          </div>
          <h4 style="margin:2px 0;">${escapeHtml(fee.description)}</h4>
          <div class="fs-xs text-muted">${escapeHtml(project ? `${project.houseNumber} — ${project.name}` : '—')} · ${escapeHtml(catLabel)} · ${escapeHtml(authLabel)}</div>
        </div>
        ${
          fee.depositType === 'refundable'
            ? `<button type="button" class="btn btn-teal btn-sm" id="fd-mark-refunded">${icon('restore', 14)} ${escapeHtml(t('markRefunded'))}</button>`
            : ''
        }
      </div>

      <div class="kpi-grid" style="grid-template-columns:repeat(auto-fit,minmax(130px,1fr));margin:0;">
        <div class="kpi-card" style="padding:10px 12px;">
          <div class="kpi-label">${escapeHtml(t('feeAmount'))}</div>
          <div class="kpi-value num" style="font-size:1.05rem;">${escapeHtml(formatPKR(fin.totalAmount))}</div>
        </div>
        <div class="kpi-card tone-teal" style="padding:10px 12px;">
          <div class="kpi-label">${escapeHtml(t('paidAmount'))}</div>
          <div class="kpi-value num" style="font-size:1.05rem;">${escapeHtml(formatPKR(fin.paidAmount))}</div>
        </div>
        <div class="kpi-card tone-danger" style="padding:10px 12px;">
          <div class="kpi-label">${escapeHtml(t('remainingBalance'))}</div>
          <div class="kpi-value num" style="font-size:1.05rem;">${escapeHtml(formatPKR(fin.remainingBalance))}</div>
        </div>
      </div>

      <div class="table-container">
        <table class="data-table">
          <tbody>
            <tr><th style="width:36%;">${escapeHtml(t('challanNumber'))}</th><td>${escapeHtml(fee.challanNumber || '—')}</td></tr>
            <tr><th>${escapeHtml(t('paidToDepartment'))}</th><td>${escapeHtml(fee.paidTo || '—')}</td></tr>
            <tr><th>${escapeHtml(t('paymentDate'))}</th><td>${escapeHtml(formatDate(fee.paymentDate, lang))}</td></tr>
            <tr><th>${escapeHtml(t('depositType'))}</th><td>${escapeHtml(depLabel)}${fee.depositType === 'refunded' ? ` (${escapeHtml(formatDate(fee.refundDate, lang))} · ${escapeHtml(formatPKR(fee.refundAmount))})` : ''}</td></tr>
            ${fee.notes ? `<tr><th>${escapeHtml(t('notes'))}</th><td>${escapeHtml(fee.notes)}</td></tr>` : ''}
            ${
              (fee.customFields || []).length
                ? `<tr><th>${escapeHtml(t('customFields'))}</th><td>${fee.customFields.map((f) => `${escapeHtml(f.label)}: <strong>${escapeHtml(f.value)}</strong>`).join(' · ')}</td></tr>`
                : ''
            }
          </tbody>
        </table>
      </div>

      <div>
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
          <div class="fw-700">${escapeHtml(t('feePaymentHistory'))} (${projectPayments.length})</div>
          ${
            fin.remainingBalance > 0
              ? `<button type="button" class="btn btn-primary btn-sm" id="fd-add-payment">${icon('plus', 14)} ${escapeHtml(t('recordFeePayment'))}</button>`
              : ''
          }
        </div>
        ${
          projectPayments.length
            ? `<div class="table-container">
                <table class="data-table">
                  <thead><tr><th>${escapeHtml(t('date'))}</th><th>${escapeHtml(t('refNo'))}</th><th>${escapeHtml(t('paymentMethod'))}</th><th>${escapeHtml(t('paidToDepartment'))}</th><th class="num">${escapeHtml(t('amount'))}</th><th></th></tr></thead>
                  <tbody>
                    ${projectPayments
                      .map(
                        (fp) => `
                      <tr>
                        <td>${escapeHtml(formatDate(fp.paymentDate, lang))}</td>
                        <td><span class="badge badge-neutral fs-xs">${escapeHtml(fp.refNo || '—')}</span></td>
                        <td>${escapeHtml(resolveConfigLabel(state, 'paymentMethods', fp.paymentMethod || 'cash', t))}</td>
                        <td>${escapeHtml(fp.paidTo || '—')}${fp.notes ? `<div class="fs-xs text-muted">${escapeHtml(fp.notes)}</div>` : ''}</td>
                        <td class="num fw-700">${escapeHtml(formatPKR(fp.amount))}</td>
                        <td><button type="button" class="btn btn-danger-soft btn-icon btn-sm" data-del-feepay="${escapeHtml(fp.id)}" title="${escapeHtml(t('delete'))}">${icon('trash', 13)}</button></td>
                      </tr>
                    `
                      )
                      .join('')}
                  </tbody>
                </table>
              </div>`
            : `<div class="fs-sm text-muted" style="padding:10px;background:var(--bg-muted);border-radius:var(--radius-sm);">No payment tranches recorded yet (Remaining: ${escapeHtml(formatPKR(fin.remainingBalance))}).</div>`
        }
      </div>

      <div>
        <div class="fw-700" style="margin-bottom:8px;">${escapeHtml(t('supportingDocuments'))} (${attachments.length})</div>
        ${
          attachments.length
            ? `<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(120px,1fr));gap:10px;">
                ${attachments
                  .map(
                    (att) => `
                  <div class="card" style="padding:6px;cursor:pointer;" data-fd-att="${escapeHtml(att.id)}">
                    <img src="${att.thumbnailUrl || att.dataUrl}" alt="${escapeHtml(att.fileName)}" style="width:100%;height:84px;object-fit:cover;border-radius:var(--radius-sm);" />
                    <div class="fs-xs text-muted" style="margin-top:4px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(att.caption || att.fileName)}</div>
                  </div>
                `
                  )
                  .join('')}
              </div>`
            : `<div class="fs-xs text-muted">No documents attached yet. Edit this fee to attach challans or approvals.</div>`
        }
      </div>
    </div>
  `;

  openModal({
    title: t('feeDetails'),
    size: 'lg',
    bodyHtml,
    footerHtml: `
      <button type="button" class="btn btn-secondary" data-modal-close>${escapeHtml(t('close'))}</button>
      <button type="button" class="btn btn-secondary" id="fd-print-voucher">${icon('printer', 15)} ${escapeHtml(t('printVoucher'))}</button>
      <button type="button" class="btn btn-primary" id="fd-edit-fee">${icon('edit', 15)} ${escapeHtml(t('edit'))}</button>
    `,
    onMount: (modalEl, close) => {
      modalEl.querySelector('#fd-print-voucher')?.addEventListener('click', () => {
        printFeeVoucher(fee, projectPayments, project, {
          categoryLabel: catLabel,
          authorityLabel: authLabel,
          depositLabel: depLabel,
          t,
        });
      });

      modalEl.querySelector('#fd-edit-fee')?.addEventListener('click', () => {
        close();
        openFeeModal({ existing: fee, state, t, onSaved: onChanged });
      });

      modalEl.querySelector('#fd-add-payment')?.addEventListener('click', () => {
        close();
        openFeePaymentModal({ fee, state, t, onSaved: onChanged });
      });

      modalEl.querySelector('#fd-mark-refunded')?.addEventListener('click', async () => {
        const ok = await confirmDialog({
          title: t('markRefunded'),
          message: `Mark security deposit "${fee.description}" (${formatPKR(fin.paidAmount || fin.totalAmount)}) as refunded?`,
          confirmLabel: t('markRefunded'),
          cancelLabel: t('cancel'),
        });
        if (!ok) return;
        await FeesRepo.markDepositRefunded(fee.id, {
          refundDate: todayISO(),
          refundAmount: fin.paidAmount || fin.totalAmount,
        });
        close();
        showToast({ type: 'success', title: t('depositRefunded'), message: formatPKR(fin.paidAmount || fin.totalAmount) });
        await onChanged?.();
      });

      modalEl.querySelectorAll('[data-fd-att]').forEach((card) => {
        card.addEventListener('click', () => {
          const att = (state.attachments || []).find((a) => a.id === card.dataset.fdAtt);
          if (att) openLightbox(att);
        });
      });

      modalEl.querySelectorAll('[data-del-feepay]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const fpId = btn.dataset.delFeepay;
          const ok = await confirmDialog({
            title: t('confirmDelete'),
            message: 'Move this fee payment record to Recently Deleted and recalculate remaining balance?',
            confirmLabel: t('delete'),
            cancelLabel: t('cancel'),
            danger: true,
          });
          if (!ok) return;
          await TrashRepo.moveFeePaymentToTrash(fpId);
          close();
          showToast({ type: 'warning', title: 'Payment removed', message: 'Balance updated.' });
          await onChanged?.();
        });
      });
    },
  });
}

export function openFeeModal({ existing = null, defaultProjectId = '', lockProject = false, state, t, onSaved } = {}) {
  const projects = (state.projects || []).filter((p) => p.status !== 'archived' || p.id === existing?.projectId);
  if (!projects.length) {
    showToast({ type: 'warning', title: 'No Project Found', message: 'Please create a construction project first.' });
    return;
  }

  const cfg = getCustomConfig(state);
  const selectedProjId = existing?.projectId || defaultProjectId || projects[0].id;
  const existingPayments = existing
    ? (state.fee_payments || []).filter((fp) => fp.feeId === existing.id && fp.projectId === existing.projectId)
    : [];
  const existingFin = existing ? computeFeeFinance(existing, existingPayments) : null;
  const hasRecordedPayments = existingPayments.length > 0;

  const attIds = existing ? Array.from(new Set([...(existing.attachmentIds || []), ...(existing.attachmentId ? [existing.attachmentId] : [])])) : [];
  const existingAttachments = attIds.map((id) => (state.attachments || []).find((a) => a.id === id)).filter(Boolean);

  const currentStatus = existing ? existingFin.paymentStatus : 'paid';
  const currentAuthority = existing?.authority || 'dha';
  const currentDepositType = existing?.depositType || 'non_refundable';

  const bodyHtml = `
    <form id="fee-form" class="form-grid" novalidate>
      <div class="form-group form-span-2">
        <label class="form-label">${escapeHtml(t('project'))} <span class="req">*</span></label>
        <select name="projectId" class="form-control" ${lockProject ? 'disabled' : ''} required>
          ${projects.map((p) => `<option value="${escapeHtml(p.id)}" ${p.id === selectedProjId ? 'selected' : ''}>${escapeHtml(p.houseNumber)} — ${escapeHtml(p.name)}</option>`).join('')}
        </select>
        ${lockProject ? `<input type="hidden" name="projectId" value="${escapeHtml(selectedProjId)}" />` : ''}
      </div>

      <div class="form-group">
        <label class="form-label">${escapeHtml(t('feeCategory'))} <span class="req">*</span></label>
        <select name="category" id="fee-cat-select" class="form-control" required>
          ${cfg.feeCategories.map((c) => `<option value="${escapeHtml(c.id)}" ${(existing?.category || 'dha_construction') === c.id ? 'selected' : ''}>${escapeHtml(resolveConfigLabel(state, 'feeCategories', c.id, t))}</option>`).join('')}
        </select>
      </div>

      <div class="form-group">
        <label class="form-label">${escapeHtml(t('feeAuthority'))} <span class="req">*</span></label>
        <select name="authority" id="fee-auth-select" class="form-control" required>
          ${cfg.feeAuthorities.map((a) => `<option value="${escapeHtml(a.id)}" ${currentAuthority === a.id ? 'selected' : ''}>${escapeHtml(resolveConfigLabel(state, 'feeAuthorities', a.id, t))}</option>`).join('')}
        </select>
      </div>

      <div class="form-group form-span-2" id="fee-custom-auth-wrap" style="display:${currentAuthority === 'other' || existing?.customAuthorityName ? 'block' : 'none'};">
        <label class="form-label">${escapeHtml(t('customAuthorityName'))} ${currentAuthority === 'other' ? '<span class="req">*</span>' : ''}</label>
        <input type="text" name="customAuthorityName" class="form-control" placeholder="e.g. Bahria Town / RUDA / Society Office" value="${escapeHtml(existing?.customAuthorityName || '')}" />
      </div>

      <div class="form-group form-span-2">
        <label class="form-label">${escapeHtml(t('description'))} <span class="req">*</span></label>
        <input type="text" name="description" class="form-control" placeholder="e.g. Building plan submission fee / Map approval challan" value="${escapeHtml(existing?.description || '')}" required />
      </div>

      <div class="form-group">
        <label class="form-label">${escapeHtml(t('challanNumber'))}</label>
        <input type="text" name="challanNumber" class="form-control" placeholder="e.g. CHL-2026-441" value="${escapeHtml(existing?.challanNumber || '')}" />
      </div>

      <div class="form-group">
        <label class="form-label">${escapeHtml(t('paidToDepartment'))}</label>
        <input type="text" name="paidTo" class="form-control" placeholder="e.g. DHA Finance Branch / LDA One Window" value="${escapeHtml(existing?.paidTo || '')}" />
      </div>

      <div class="form-group">
        <label class="form-label">${escapeHtml(t('feeAmount'))} <span class="req">*</span></label>
        <input type="number" name="amount" id="fee-amount-input" class="form-control" min="1" step="any" placeholder="75000" value="${escapeHtml(existing?.amount ?? '')}" required />
      </div>

      <div class="form-group">
        <label class="form-label">${escapeHtml(t('paymentDate'))} <span class="req">*</span></label>
        <input type="date" name="paymentDate" class="form-control" value="${escapeHtml(existing?.paymentDate || todayISO())}" required />
      </div>

      <div class="form-group">
        <label class="form-label">${escapeHtml(t('paymentMethod'))}</label>
        <select name="paymentMethod" class="form-control">
          ${cfg.paymentMethods.map((m) => `<option value="${escapeHtml(m.id)}" ${(existing?.paymentMethod || 'bank') === m.id ? 'selected' : ''}>${escapeHtml(resolveConfigLabel(state, 'paymentMethods', m.id, t))}</option>`).join('')}
        </select>
      </div>

      <div class="form-group">
        <label class="form-label">${escapeHtml(t('depositType'))}</label>
        <select name="depositType" id="fee-deposit-select" class="form-control">
          <option value="non_refundable" ${currentDepositType === 'non_refundable' ? 'selected' : ''}>${escapeHtml(t('depositNonRefundable'))}</option>
          <option value="refundable" ${currentDepositType === 'refundable' ? 'selected' : ''}>${escapeHtml(t('depositRefundable'))}</option>
          <option value="refunded" ${currentDepositType === 'refunded' ? 'selected' : ''}>${escapeHtml(t('depositRefunded'))}</option>
        </select>
      </div>

      <div class="form-group" id="fee-refund-date-wrap" style="display:${currentDepositType === 'refunded' ? 'block' : 'none'};">
        <label class="form-label">${escapeHtml(t('refundDate'))}</label>
        <input type="date" name="refundDate" class="form-control" value="${escapeHtml(existing?.refundDate || todayISO())}" />
      </div>

      <div class="form-group" id="fee-refund-amt-wrap" style="display:${currentDepositType === 'refunded' ? 'block' : 'none'};">
        <label class="form-label">${escapeHtml(t('refundAmount'))}</label>
        <input type="number" name="refundAmount" class="form-control" min="0" step="any" value="${escapeHtml(existing?.refundAmount ?? existing?.paidAmount ?? existing?.amount ?? '')}" />
      </div>

      ${
        hasRecordedPayments
          ? `<div class="form-group form-span-2" style="background:var(--bg-muted);padding:10px 12px;border-radius:var(--radius-sm);">
              <div class="fs-xs text-muted">Payment Ledger Active (${existingPayments.length} transaction(s) recorded):</div>
              <div class="fw-600 fs-sm" style="margin-top:2px;">Paid: ${escapeHtml(formatPKR(existingFin.paidAmount))} · Remaining Balance: <span id="fee-live-balance">${escapeHtml(formatPKR(existingFin.remainingBalance))}</span></div>
            </div>`
          : `<div class="form-group">
              <label class="form-label">${escapeHtml(t('paymentStatus'))}</label>
              <select name="paymentStatus" id="fee-status-select" class="form-control">
                <option value="paid" ${currentStatus === 'paid' ? 'selected' : ''}>${escapeHtml(t('statusPaid'))}</option>
                <option value="partial" ${currentStatus === 'partial' ? 'selected' : ''}>${escapeHtml(t('statusPartial'))}</option>
                <option value="pending" ${currentStatus === 'pending' ? 'selected' : ''}>${escapeHtml(t('statusPending'))}</option>
              </select>
            </div>
            <div class="form-group" id="fee-partial-wrap" style="display:${currentStatus === 'partial' ? 'block' : 'none'};">
              <label class="form-label">${escapeHtml(t('paidAmount'))}</label>
              <input type="number" name="paidAmount" id="fee-paid-input" class="form-control" min="0" step="any" value="${escapeHtml(existing?.paidAmount ?? 0)}" />
              <div class="fs-xs text-muted" style="margin-top:4px;">${escapeHtml(t('remainingBalance'))}: <strong id="fee-live-balance">${escapeHtml(formatPKR(existing?.remainingBalance ?? 0))}</strong></div>
            </div>`
      }

      <div class="form-group form-span-2">
        <label class="form-label">${escapeHtml(t('notes'))}</label>
        <textarea name="notes" class="form-control" rows="2" placeholder="Approval stage, file number, inspector remarks...">${escapeHtml(existing?.notes || '')}</textarea>
      </div>

      ${renderCustomFieldsSection(existing?.customFields || [], t)}
      <div class="form-span-2" id="fee-multi-uploader"></div>
      ${existing?.refNo || existing?.updatedAt ? `<div class="form-span-2 fs-xs text-muted">${existing?.refNo ? `<strong>${escapeHtml(t('refNo'))}:</strong> ${escapeHtml(existing.refNo)} · ` : ''}${existing?.updatedAt ? `${escapeHtml(t('lastModified'))}: <strong>${escapeHtml(formatDateTime(existing.updatedAt))}</strong>` : ''}</div>` : ''}
    </form>
  `;

  openModal({
    title: existing ? `${t('editFee')} — ${existing.description}` : t('addFee'),
    size: 'lg',
    bodyHtml,
    footerHtml: `
      <button type="button" class="btn btn-secondary" data-modal-close>${escapeHtml(t('cancel'))}</button>
      <button type="submit" form="fee-form" class="btn btn-primary" id="save-fee-btn">${icon('check', 16)} ${escapeHtml(t('save'))}</button>
    `,
    onMount: (modalEl, close) => {
      const form = modalEl.querySelector('#fee-form');
      const saveBtn = modalEl.querySelector('#save-fee-btn');
      const catSelect = modalEl.querySelector('#fee-cat-select');
      const authSelect = modalEl.querySelector('#fee-auth-select');
      const authWrap = modalEl.querySelector('#fee-custom-auth-wrap');
      const depSelect = modalEl.querySelector('#fee-deposit-select');
      const refDateWrap = modalEl.querySelector('#fee-refund-date-wrap');
      const refAmtWrap = modalEl.querySelector('#fee-refund-amt-wrap');
      const statusSelect = modalEl.querySelector('#fee-status-select');
      const partialWrap = modalEl.querySelector('#fee-partial-wrap');
      const amountInput = modalEl.querySelector('#fee-amount-input');
      const paidInput = modalEl.querySelector('#fee-paid-input');
      const liveBalEl = modalEl.querySelector('#fee-live-balance');

      const uploader = mountMultiAttachmentUploader(modalEl.querySelector('#fee-multi-uploader'), {
        existingAttachments,
        label: t('attachMultipleDocs'),
        type: 'fee_document',
      });
      const readCustomFields = bindCustomFieldsEditor(form);

      if (!existing) {
        catSelect?.addEventListener('change', () => {
          if (catSelect.value === 'security_deposit' && depSelect.value === 'non_refundable') {
            depSelect.value = 'refundable';
          }
        });
      }

      authSelect?.addEventListener('change', () => {
        if (authSelect.value === 'other') authWrap.style.display = 'block';
        else authWrap.style.display = 'none';
      });

      depSelect?.addEventListener('change', () => {
        const showRefund = depSelect.value === 'refunded';
        refDateWrap.style.display = showRefund ? 'block' : 'none';
        refAmtWrap.style.display = showRefund ? 'block' : 'none';
      });

      const refreshLiveBalance = () => {
        const amt = Number(amountInput?.value || 0);
        if (hasRecordedPayments && liveBalEl) {
          liveBalEl.textContent = formatPKR(Math.max(0, roundMoney(amt - existingFin.paidAmount)));
        } else if (paidInput && liveBalEl) {
          const paid = Number(paidInput.value || 0);
          liveBalEl.textContent = formatPKR(Math.max(0, roundMoney(amt - paid)));
        }
      };

      statusSelect?.addEventListener('change', () => {
        if (partialWrap) partialWrap.style.display = statusSelect.value === 'partial' ? 'block' : 'none';
        refreshLiveBalance();
      });
      amountInput?.addEventListener('input', refreshLiveBalance);
      paidInput?.addEventListener('input', refreshLiveBalance);

      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(form);
        const amt = Number(fd.get('amount'));
        const st = hasRecordedPayments ? existingFin.paymentStatus : (fd.get('paymentStatus') || 'paid');
        const paidAmt = hasRecordedPayments
          ? existingFin.paidAmount
          : (st === 'paid' ? amt : st === 'partial' ? Number(fd.get('paidAmount') || 0) : 0);

        const payload = {
          id: existing?.id,
          projectId: fd.get('projectId'),
          category: fd.get('category'),
          authority: fd.get('authority'),
          customAuthorityName: fd.get('customAuthorityName') || '',
          description: fd.get('description'),
          challanNumber: fd.get('challanNumber') || '',
          paidTo: fd.get('paidTo') || '',
          amount: amt,
          paymentDate: fd.get('paymentDate'),
          paymentMethod: fd.get('paymentMethod') || 'bank',
          paymentStatus: st,
          paidAmount: paidAmt,
          depositType: fd.get('depositType') || 'non_refundable',
          refundDate: fd.get('refundDate') || '',
          refundAmount: fd.get('refundAmount') ? Number(fd.get('refundAmount')) : undefined,
          notes: fd.get('notes') || '',
          customFields: readCustomFields(),
        };

        const check = validateFee(payload);
        if (!check.valid) {
          showToast({ type: 'error', title: 'Validation Error', message: check.errors[0] });
          return;
        }

        const dupes = findPotentialDuplicates('fee', payload, state);
        if (dupes.length > 0) {
          const proceed = await confirmDialog({
            title: t('duplicateDetected'),
            message: `A matching fee record already exists in this project (${dupes[0].label}). Save anyway?`,
            confirmLabel: 'Save Anyway',
            cancelLabel: t('cancel'),
          });
          if (!proceed) return;
        }

        saveBtn.disabled = true;
        try {
          const saved = await FeesRepo.save(payload);
          const attIds = await uploader.persistAttachments({
            projectId: saved.projectId,
            linkedEntityType: 'fee',
            linkedEntityId: saved.id,
            captionPrefix: saved.refNo || 'Fee',
          });
          await FeesRepo.save(
            { ...saved, attachmentIds: attIds, attachmentId: attIds[0] || null },
            { createInitialPayment: false, skipAudit: true }
          );
          close();
          showToast({ type: 'success', title: existing ? 'Fee updated' : 'Fee saved', message: formatPKR(saved.amount) });
          await onSaved?.(saved);
        } catch (err) {
          showToast({ type: 'error', title: 'Save Failed', message: err.message });
        } finally {
          saveBtn.disabled = false;
        }
      });
    },
  });
}

let feesFilter = {
  query: '',
  projectId: 'all',
  category: 'all',
  authority: 'all',
  status: 'all',
  depositType: 'all',
  fromDate: '',
  toDate: '',
  sort: 'newest',
};

/**
 * Reusable Fees table & KPI renderer.
 * When lockedProjectId is provided (e.g. inside Project Detail tab), strictly isolates to that project only!
 */
export function renderFeesModuleView(targetEl, { state, lang, t, refreshData, lockedProjectId = null, navigate = null } = {}) {
  const cfg = getCustomConfig(state);
  const projectMap = new Map((state.projects || []).map((p) => [p.id, p]));
  const attachmentMap = new Map((state.attachments || []).map((a) => [a.id, a]));
  const filter = lockedProjectId
    ? { ...feesFilter, projectId: lockedProjectId }
    : feesFilter;

  const activeProjects = (state.projects || []).filter((p) => p.status !== 'archived' || p.id === filter.projectId);

  targetEl.innerHTML = `
    ${
      !lockedProjectId
        ? `<div class="page-header">
            <div class="page-title-block">
              <h1>${escapeHtml(t('feesTitle'))}</h1>
              <p>${escapeHtml(t('feesDesc'))}</p>
            </div>
            <div class="page-actions">
              <button type="button" class="btn btn-secondary" id="fees-quick-config-btn">${icon('sliders', 16)} ${escapeHtml(t('quickAddFeeConfig'))}</button>
              <button type="button" class="btn btn-secondary" id="fees-print-summary-btn">${icon('printer', 16)} ${escapeHtml(t('printDocument'))}</button>
              ${navigate ? `<button type="button" class="btn btn-secondary" id="fees-view-report-btn">${icon('reports', 16)} ${escapeHtml(t('viewReports'))}</button>` : ''}
              <button type="button" class="btn btn-primary" id="fees-add-btn">${icon('plus', 17)} ${escapeHtml(t('addFee'))}</button>
            </div>
          </div>`
        : `<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:14px;">
            <div>
              <h3 style="margin:0;">${escapeHtml(t('fees'))}</h3>
              <div class="fs-xs text-muted">${escapeHtml(t('projectIsolatedNotice'))}</div>
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              <button type="button" class="btn btn-secondary btn-sm" id="fees-print-summary-btn">${icon('printer', 15)} ${escapeHtml(t('printDocument'))}</button>
              ${navigate ? `<button type="button" class="btn btn-secondary btn-sm" id="fees-view-report-btn">${icon('reports', 15)} ${escapeHtml(t('viewReports'))}</button>` : ''}
              <button type="button" class="btn btn-primary btn-sm" id="fees-add-btn">${icon('plus', 15)} ${escapeHtml(t('addFee'))}</button>
            </div>
          </div>`
    }

    <div id="fees-project-banner"></div>
    <div class="kpi-grid" id="fees-kpi-row" style="margin-bottom:18px;"></div>

    <div class="toolbar">
      <div class="toolbar-search">
        ${icon('search', 16)}
        <input type="search" id="fees-search-input" placeholder="Search challan #, purpose, authority, paid to, ref #..." value="${escapeHtml(filter.query)}" />
      </div>
      ${
        !lockedProjectId
          ? `<select id="fees-project-filter" class="form-control" style="max-width:220px;">
              <option value="all">${escapeHtml(t('allProjects'))}</option>
              ${activeProjects.map((p) => `<option value="${escapeHtml(p.id)}" ${filter.projectId === p.id ? 'selected' : ''}>${escapeHtml(p.houseNumber)} — ${escapeHtml(p.name)}</option>`).join('')}
            </select>`
          : ''
      }
      <select id="fees-category-filter" class="form-control" style="max-width:190px;">
        <option value="all">${escapeHtml(t('allCategories'))}</option>
        ${cfg.feeCategories.map((c) => `<option value="${escapeHtml(c.id)}" ${filter.category === c.id ? 'selected' : ''}>${escapeHtml(resolveConfigLabel(state, 'feeCategories', c.id, t))}</option>`).join('')}
      </select>
      <select id="fees-authority-filter" class="form-control" style="max-width:170px;">
        <option value="all">${escapeHtml(t('allAuthorities'))}</option>
        ${cfg.feeAuthorities.map((a) => `<option value="${escapeHtml(a.id)}" ${filter.authority === a.id ? 'selected' : ''}>${escapeHtml(resolveConfigLabel(state, 'feeAuthorities', a.id, t))}</option>`).join('')}
      </select>
      <select id="fees-status-filter" class="form-control" style="max-width:150px;">
        <option value="all">${escapeHtml(t('allStatuses'))}</option>
        <option value="paid" ${filter.status === 'paid' ? 'selected' : ''}>${escapeHtml(t('statusPaid'))}</option>
        <option value="partial" ${filter.status === 'partial' ? 'selected' : ''}>${escapeHtml(t('statusPartial'))}</option>
        <option value="pending" ${filter.status === 'pending' ? 'selected' : ''}>${escapeHtml(t('statusPending'))}</option>
      </select>
      <select id="fees-deposit-filter" class="form-control" style="max-width:170px;">
        <option value="all">${escapeHtml(t('allDepositTypes'))}</option>
        <option value="non_refundable" ${filter.depositType === 'non_refundable' ? 'selected' : ''}>${escapeHtml(t('depositNonRefundable'))}</option>
        <option value="refundable" ${filter.depositType === 'refundable' ? 'selected' : ''}>${escapeHtml(t('depositRefundable'))}</option>
        <option value="refunded" ${filter.depositType === 'refunded' ? 'selected' : ''}>${escapeHtml(t('depositRefunded'))}</option>
      </select>
      <input type="date" id="fees-from-date" class="form-control" style="max-width:145px;" value="${escapeHtml(filter.fromDate)}" title="From Date" />
      <input type="date" id="fees-to-date" class="form-control" style="max-width:145px;" value="${escapeHtml(filter.toDate)}" title="To Date" />
      <select id="fees-sort-select" class="form-control" style="max-width:155px;">
        <option value="newest" ${filter.sort === 'newest' ? 'selected' : ''}>${escapeHtml(t('newestFirst'))}</option>
        <option value="oldest" ${filter.sort === 'oldest' ? 'selected' : ''}>${escapeHtml(t('oldestFirst'))}</option>
        <option value="amount_desc" ${filter.sort === 'amount_desc' ? 'selected' : ''}>${escapeHtml(t('highestAmount'))}</option>
        <option value="amount_asc" ${filter.sort === 'amount_asc' ? 'selected' : ''}>${escapeHtml(t('lowestAmount'))}</option>
      </select>
    </div>

    <div id="fees-table-area"></div>
  `;

  const computeFiltered = () => {
    const activeProjId = lockedProjectId || filter.projectId;
    const q = filter.query.trim().toLowerCase();
    const list = (state.fees || []).filter((f) => {
      if (activeProjId !== 'all' && f.projectId !== activeProjId) return false;
      if (filter.category !== 'all' && f.category !== filter.category) return false;
      if (filter.authority !== 'all' && f.authority !== filter.authority) return false;
      if (filter.depositType !== 'all' && f.depositType !== filter.depositType) return false;
      if (filter.fromDate && f.paymentDate < filter.fromDate) return false;
      if (filter.toDate && f.paymentDate > filter.toDate) return false;
      const fin = computeFeeFinance(f, (state.fee_payments || []).filter((fp) => fp.projectId === f.projectId));
      if (filter.status !== 'all' && fin.paymentStatus !== filter.status) return false;
      if (!q) return true;
      const proj = projectMap.get(f.projectId);
      const authLbl = getAuthorityLabel(f, state, t);
      const catLbl = resolveConfigLabel(state, 'feeCategories', f.category, t);
      return `${f.refNo || ''} ${f.challanNumber || ''} ${f.description} ${f.paidTo || ''} ${authLbl} ${catLbl} ${f.notes || ''} ${proj?.houseNumber || ''} ${proj?.name || ''}`
        .toLowerCase()
        .includes(q);
    });

    list.sort((a, b) => {
      if (filter.sort === 'oldest') return (a.paymentDate || '').localeCompare(b.paymentDate || '');
      if (filter.sort === 'amount_desc') return b.amount - a.amount;
      if (filter.sort === 'amount_asc') return a.amount - b.amount;
      return (b.paymentDate || '').localeCompare(a.paymentDate || '') || (b.createdAt || '').localeCompare(a.createdAt || '');
    });

    return list;
  };

  const renderTable = () => {
    const activeProjId = lockedProjectId || filter.projectId;
    const selectedProj = activeProjId !== 'all' ? projectMap.get(activeProjId) : null;
    const bannerEl = targetEl.querySelector('#fees-project-banner');
    if (bannerEl) {
      if (!lockedProjectId && selectedProj) {
        bannerEl.innerHTML = `
          <div class="system-banner info" style="margin-bottom:14px;border-radius:var(--radius-md);">
            <div class="system-banner-content">${icon('projects', 16)} <span><strong>${escapeHtml(selectedProj.houseNumber)} — ${escapeHtml(selectedProj.name)}:</strong> ${escapeHtml(t('projectIsolatedNotice'))}</span></div>
          </div>
        `;
      } else {
        bannerEl.innerHTML = '';
      }
    }

    const list = computeFiltered();
    let totalAmount = 0;
    let totalPaid = 0;
    let totalRemaining = 0;
    let refundableSum = 0;
    let refundedSum = 0;

    const enriched = list.map((f) => {
      const fin = computeFeeFinance(f, (state.fee_payments || []).filter((fp) => fp.projectId === f.projectId));
      totalAmount = roundMoney(totalAmount + fin.totalAmount);
      totalPaid = roundMoney(totalPaid + fin.paidAmount);
      totalRemaining = roundMoney(totalRemaining + fin.remainingBalance);
      if (f.depositType === 'refundable') {
        refundableSum = roundMoney(refundableSum + (fin.paidAmount > 0 ? fin.paidAmount : fin.totalAmount));
      } else if (f.depositType === 'refunded') {
        refundedSum = roundMoney(refundedSum + roundMoney(f.refundAmount || fin.paidAmount || fin.totalAmount));
      }
      return { fee: f, fin };
    });

    targetEl.querySelector('#fees-kpi-row').innerHTML = `
      <div class="kpi-card tone-blue">
        <div class="kpi-label">${escapeHtml(t('totalFeesDocs'))}</div>
        <div class="kpi-value num">${escapeHtml(formatPKR(totalAmount))}</div>
        <div class="kpi-meta">${enriched.length} fee record(s)</div>
      </div>
      <div class="kpi-card tone-teal">
        <div class="kpi-label">${escapeHtml(t('feesPaidTotal'))}</div>
        <div class="kpi-value num">${escapeHtml(formatPKR(totalPaid))}</div>
      </div>
      <div class="kpi-card tone-danger">
        <div class="kpi-label">${escapeHtml(t('feesPendingTotal'))}</div>
        <div class="kpi-value num">${escapeHtml(formatPKR(totalRemaining))}</div>
      </div>
      <div class="kpi-card tone-warning">
        <div class="kpi-label">${escapeHtml(t('refundableDepositsTotal'))}</div>
        <div class="kpi-value num">${escapeHtml(formatPKR(refundableSum))}</div>
        ${refundedSum > 0 ? `<div class="kpi-meta">${escapeHtml(t('refundedDepositsTotal'))}: ${escapeHtml(formatPKR(refundedSum))}</div>` : ''}
      </div>
    `;

    const area = targetEl.querySelector('#fees-table-area');
    if (!enriched.length) {
      area.innerHTML = `
        <div class="empty-state">
          <div class="empty-state-icon">${icon('fees', 26)}</div>
          <h3 class="empty-state-title">${escapeHtml(t('noRecords'))}</h3>
          <p class="empty-state-desc">${escapeHtml(t('feesDesc'))}</p>
          <button type="button" class="btn btn-primary" id="fees-empty-add">${icon('plus', 16)} ${escapeHtml(t('addFee'))}</button>
        </div>
      `;
      area.querySelector('#fees-empty-add')?.addEventListener('click', () => {
        openFeeModal({
          defaultProjectId: lockedProjectId || (filter.projectId !== 'all' ? filter.projectId : ''),
          lockProject: Boolean(lockedProjectId),
          state,
          t,
          onSaved: refreshData,
        });
      });
      return;
    }

    area.innerHTML = `
      <div class="table-container">
        <table class="data-table">
          <thead>
            <tr>
              <th>${escapeHtml(t('date'))}</th>
              <th>${escapeHtml(t('feeCategory'))} &amp; ${escapeHtml(t('feeAuthority'))}</th>
              <th>${escapeHtml(t('description'))}</th>
              ${!lockedProjectId ? `<th>${escapeHtml(t('project'))}</th>` : ''}
              <th>${escapeHtml(t('paymentStatus'))}</th>
              <th class="num">${escapeHtml(t('feeAmount'))}</th>
              <th class="num">${escapeHtml(t('paidAmount'))}</th>
              <th class="num">${escapeHtml(t('remainingBalance'))}</th>
              <th>Docs</th>
              <th>${escapeHtml(t('actions'))}</th>
            </tr>
          </thead>
          <tbody>
            ${enriched
              .map(({ fee, fin }) => {
                const proj = projectMap.get(fee.projectId);
                const catLabel = resolveConfigLabel(state, 'feeCategories', fee.category, t);
                const authLabel = getAuthorityLabel(fee, state, t);
                const attIds = Array.from(new Set([...(fee.attachmentIds || []), ...(fee.attachmentId ? [fee.attachmentId] : [])]));
                const firstAtt = attIds.length ? attachmentMap.get(attIds[0]) : null;
                return `
                  <tr>
                    <td>${escapeHtml(formatDate(fee.paymentDate, lang))}</td>
                    <td>
                      <div class="fw-600">${escapeHtml(catLabel)}</div>
                      <div class="fs-xs text-muted">${escapeHtml(authLabel)}${fee.paidTo ? ` · ${escapeHtml(fee.paidTo)}` : ''}</div>
                    </td>
                    <td>
                      <div class="fw-600">${escapeHtml(fee.description)} ${fee.refNo ? `<span class="badge badge-neutral fs-xs">${escapeHtml(fee.refNo)}</span>` : ''}</div>
                      <div class="fs-xs text-muted">
                        ${fee.challanNumber ? `Challan #: ${escapeHtml(fee.challanNumber)}` : ''}
                        ${getDepositBadge(fee.depositType, t)}
                      </div>
                    </td>
                    ${!lockedProjectId ? `<td>${escapeHtml(proj ? `${proj.houseNumber}` : '—')}</td>` : ''}
                    <td>${getStatusBadge(fin.paymentStatus, t)}</td>
                    <td class="num fw-700">${escapeHtml(formatPKR(fin.totalAmount))}</td>
                    <td class="num" style="color:var(--teal-700);">${escapeHtml(formatPKR(fin.paidAmount))}</td>
                    <td class="num" style="color:${fin.remainingBalance > 0 ? 'var(--danger-600)' : 'var(--text-muted)'};">${escapeHtml(formatPKR(fin.remainingBalance))}</td>
                    <td>
                      ${
                        firstAtt
                          ? `<button type="button" class="receipt-thumb-btn" data-view-fee-att="${escapeHtml(fee.id)}" title="${attIds.length} document(s)">
                              <img src="${firstAtt.thumbnailUrl || firstAtt.dataUrl}" alt="Doc" />
                              ${attIds.length > 1 ? `<span class="badge badge-neutral fs-xs" style="margin-left:3px;">+${attIds.length - 1}</span>` : ''}
                            </button>`
                          : '—'
                      }
                    </td>
                    <td>
                      <div class="table-actions">
                        <button type="button" class="btn btn-secondary btn-icon btn-sm" data-view-fee="${escapeHtml(fee.id)}" title="${escapeHtml(t('viewDetails'))}">${icon('eye', 14)}</button>
                        ${
                          fin.remainingBalance > 0
                            ? `<button type="button" class="btn btn-teal btn-icon btn-sm" data-pay-fee="${escapeHtml(fee.id)}" title="${escapeHtml(t('recordFeePayment'))}">${icon('wallet', 14)}</button>`
                            : ''
                        }
                        <button type="button" class="btn btn-secondary btn-icon btn-sm" data-print-fee="${escapeHtml(fee.id)}" title="${escapeHtml(t('printVoucher'))}">${icon('printer', 14)}</button>
                        <button type="button" class="btn btn-secondary btn-icon btn-sm" data-edit-fee="${escapeHtml(fee.id)}" title="${escapeHtml(t('edit'))}">${icon('edit', 14)}</button>
                        <button type="button" class="btn btn-danger-soft btn-icon btn-sm" data-del-fee="${escapeHtml(fee.id)}" title="${escapeHtml(t('delete'))}">${icon('trash', 14)}</button>
                      </div>
                    </td>
                  </tr>
                `;
              })
              .join('')}
          </tbody>
        </table>
      </div>
    `;

    area.querySelectorAll('[data-view-fee-att]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const f = (state.fees || []).find((x) => x.id === btn.dataset.viewFeeAtt);
        const firstId = f?.attachmentIds?.[0] || f?.attachmentId;
        const att = firstId ? attachmentMap.get(firstId) : null;
        if (att) openLightbox(att);
      });
    });

    area.querySelectorAll('[data-view-fee]').forEach((btn) => {
      btn.addEventListener('click', () => {
        openFeeDetailModal({ feeId: btn.dataset.viewFee, state, lang, t, onChanged: refreshData });
      });
    });

    area.querySelectorAll('[data-pay-fee]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const fee = (state.fees || []).find((f) => f.id === btn.dataset.payFee);
        if (fee) openFeePaymentModal({ fee, state, t, onSaved: refreshData });
      });
    });

    area.querySelectorAll('[data-print-fee]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const fee = (state.fees || []).find((f) => f.id === btn.dataset.printFee);
        if (!fee) return;
        const proj = projectMap.get(fee.projectId);
        const payments = (state.fee_payments || []).filter((fp) => fp.feeId === fee.id && fp.projectId === fee.projectId);
        printFeeVoucher(fee, payments, proj, {
          categoryLabel: resolveConfigLabel(state, 'feeCategories', fee.category, t),
          authorityLabel: getAuthorityLabel(fee, state, t),
          depositLabel: getDepositLabel(fee.depositType, t),
          t,
        });
      });
    });

    area.querySelectorAll('[data-edit-fee]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const fee = (state.fees || []).find((f) => f.id === btn.dataset.editFee);
        if (fee) openFeeModal({ existing: fee, lockProject: Boolean(lockedProjectId), state, t, onSaved: refreshData });
      });
    });

    area.querySelectorAll('[data-del-fee]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const fee = (state.fees || []).find((f) => f.id === btn.dataset.delFee);
        if (!fee) return;
        const ok = await confirmDialog({
          title: t('confirmDelete'),
          message: `Move "${fee.description}" (${formatPKR(fee.amount)}) and its payment history to Recently Deleted?`,
          confirmLabel: t('delete'),
          cancelLabel: t('cancel'),
          danger: true,
        });
        if (!ok) return;
        const trashEntry = await TrashRepo.moveFeeToTrash(fee.id);
        showToast({
          type: 'warning',
          title: 'Fee moved to Recently Deleted',
          message: fee.description,
          actionLabel: t('undo'),
          onAction: async () => {
            if (trashEntry?.id) {
              await TrashRepo.restore(trashEntry.id);
              await refreshData();
            }
          },
        });
        await refreshData();
      });
    });
  };

  renderTable();

  targetEl.querySelector('#fees-add-btn')?.addEventListener('click', () => {
    openFeeModal({
      defaultProjectId: lockedProjectId || (filter.projectId !== 'all' ? filter.projectId : ''),
      lockProject: Boolean(lockedProjectId),
      state,
      t,
      onSaved: refreshData,
    });
  });

  targetEl.querySelector('#fees-quick-config-btn')?.addEventListener('click', () => {
    openQuickFeeConfigModal({ state, t, onSaved: refreshData });
  });

  targetEl.querySelector('#fees-view-report-btn')?.addEventListener('click', () => {
    const activeProjId = lockedProjectId || filter.projectId;
    navigate?.('reports', {
      scope: 'fees',
      ...(activeProjId && activeProjId !== 'all' ? { projectId: activeProjId } : {}),
    });
  });

  targetEl.querySelector('#fees-print-summary-btn')?.addEventListener('click', () => {
    const list = computeFiltered();
    const activeProjId = lockedProjectId || filter.projectId;
    const proj = activeProjId !== 'all' ? projectMap.get(activeProjId) : null;
    let sumAmt = 0;
    let sumPaid = 0;
    let sumBal = 0;
    const rows = list.map((f) => {
      const fin = computeFeeFinance(f, (state.fee_payments || []).filter((fp) => fp.projectId === f.projectId));
      sumAmt = roundMoney(sumAmt + fin.totalAmount);
      sumPaid = roundMoney(sumPaid + fin.paidAmount);
      sumBal = roundMoney(sumBal + fin.remainingBalance);
      const p = projectMap.get(f.projectId);
      return [
        formatDate(f.paymentDate, lang),
        p ? p.houseNumber : '—',
        resolveConfigLabel(state, 'feeCategories', f.category, t),
        getAuthorityLabel(f, state, t),
        f.description,
        f.challanNumber || '—',
        formatPKR(fin.totalAmount),
        formatPKR(fin.paidAmount),
        formatPKR(fin.remainingBalance),
      ];
    });
    printStructuredSheet({
      title: 'Fees, Approvals & Documentation Summary',
      subtitle: proj ? `${proj.houseNumber} — ${proj.name} (Client: ${proj.clientName || '—'})` : 'Portfolio Fees Ledger',
      metaRows: [
        ['Scope', proj ? `Project Isolated (${proj.houseNumber})` : 'Filtered Portfolio View'],
        ['Records Count', String(rows.length)],
        ['Total Fees / Paid / Balance', `${formatPKR(sumAmt)} / ${formatPKR(sumPaid)} / ${formatPKR(sumBal)}`],
      ],
      tableHeaders: ['Date', 'Project', 'Category', 'Authority', 'Description', 'Challan #', 'Amount', 'Paid', 'Balance'],
      tableRows: rows,
      totalsRow: ['TOTAL', '', '', '', '', `${rows.length} record(s)`, formatPKR(sumAmt), formatPKR(sumPaid), formatPKR(sumBal)],
    });
  });

  const bindFilter = (sel, key) => {
    targetEl.querySelector(sel)?.addEventListener('input', (e) => {
      filter[key] = e.target.value;
      renderTable();
    });
    targetEl.querySelector(sel)?.addEventListener('change', (e) => {
      filter[key] = e.target.value;
      renderTable();
    });
  };
  bindFilter('#fees-search-input', 'query');
  if (!lockedProjectId) bindFilter('#fees-project-filter', 'projectId');
  bindFilter('#fees-category-filter', 'category');
  bindFilter('#fees-authority-filter', 'authority');
  bindFilter('#fees-status-filter', 'status');
  bindFilter('#fees-deposit-filter', 'depositType');
  bindFilter('#fees-from-date', 'fromDate');
  bindFilter('#fees-to-date', 'toDate');
  bindFilter('#fees-sort-select', 'sort');
}

export function renderFeesPage(container, ctx, params = {}) {
  if (params?.projectId) {
    feesFilter.projectId = params.projectId;
  }
  renderFeesModuleView(container, {
    state: ctx.state,
    lang: ctx.lang,
    t: ctx.t,
    refreshData: ctx.refreshData,
    navigate: ctx.navigate,
    lockedProjectId: null,
  });
}
