/* ==========================================================================
   CONSTRUCT PRO — Suppliers & Contractors Ledger, Bills & Partial Payments
   ========================================================================== */

import { icon } from '../components/icons.js';
import { openModal, confirmDialog } from '../components/modal.js';
import { showToast } from '../components/toast.js';
import {
  SuppliersRepo,
  SupplierBillsRepo,
  SupplierPaymentsRepo,
  TrashRepo,
} from '../database/repositories.js';
import {
  validateSupplier,
  validateSupplierBill,
  validateSupplierPayment,
  findPotentialDuplicates,
} from '../utils/validators.js';
import {
  formatPKR,
  formatDate,
  todayISO,
  escapeHtml,
  generateId,
  roundMoney,
} from '../utils/formatters.js';
import { computeSupplierFinance } from '../utils/finance.js';
import { getCustomConfig, resolveConfigLabel, renderCustomFieldsSection, bindCustomFieldsEditor, renderCustomFieldsSummary } from '../utils/config-helper.js';
import { printStructuredSheet } from '../reports/print-view.js';

export function renderSuppliers(container, ctx) {
  const { state, t, refresh } = ctx;
  let search = '';
  let typeFilter = 'all';

  const render = () => {
    const suppliers = (state.suppliers || []).filter((s) => {
      if (typeFilter !== 'all' && s.type !== typeFilter) return false;
      if (search) {
        const hay = `${s.refNo || ''} ${s.name} ${s.tradeCategory} ${s.contactPerson} ${s.phone}`.toLowerCase();
        if (!hay.includes(search.toLowerCase())) return false;
      }
      return true;
    });

    const ledgers = suppliers.map((s) => computeSupplierFinance(s, state));
    const totalBilledAll = roundMoney(ledgers.reduce((sum, l) => sum + l.totalBilled, 0));
    const totalPaidAll = roundMoney(ledgers.reduce((sum, l) => sum + l.totalPaid, 0));
    const totalOutstandingAll = roundMoney(ledgers.reduce((sum, l) => sum + Math.max(0, l.outstandingBalance), 0));

    container.innerHTML = `
      <div class="section-stack page-enter">
        <div class="page-header">
          <div>
            <h1 class="page-header-title">${escapeHtml(t('suppliers'))}</h1>
            <p class="page-header-desc">${escapeHtml(t('suppliersDesc'))}</p>
          </div>
          <div class="page-header-actions">
            <button type="button" class="btn btn-secondary" id="sup-add-bill-btn">${icon('spreadsheet', 16)} ${escapeHtml(t('addSupplierBill'))}</button>
            <button type="button" class="btn btn-teal" id="sup-add-pay-btn">${icon('wallet', 16)} ${escapeHtml(t('recordSupplierPayment'))}</button>
            <button type="button" class="btn btn-primary" id="sup-add-btn">${icon('plus', 16)} ${escapeHtml(t('addSupplier'))}</button>
          </div>
        </div>

        <div class="kpi-grid">
          <div class="kpi-card tone-navy">
            <div class="kpi-label">Registered Vendors</div>
            <div class="kpi-value num">${suppliers.length}</div>
            <div class="kpi-meta">${suppliers.filter((s) => s.type === 'supplier').length} suppliers · ${suppliers.filter((s) => s.type === 'contractor').length} contractors</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label">Total Billed / Invoiced</div>
            <div class="kpi-value num">${formatPKR(totalBilledAll)}</div>
            <div class="kpi-meta">Linked materials + contractor bills</div>
          </div>
          <div class="kpi-card tone-success">
            <div class="kpi-label">Total Paid / Advances</div>
            <div class="kpi-value num">${formatPKR(totalPaidAll)}</div>
            <div class="kpi-meta">Partial, advance & settled payouts</div>
          </div>
          <div class="kpi-card ${totalOutstandingAll > 0 ? 'tone-danger' : 'tone-success'}">
            <div class="kpi-label">Outstanding Payable</div>
            <div class="kpi-value num">${formatPKR(totalOutstandingAll)}</div>
            <div class="kpi-meta">${totalOutstandingAll > 0 ? 'Balance due to vendors' : 'All accounts settled'}</div>
          </div>
        </div>

        <div class="toolbar">
          <div class="toolbar-group">
            <div class="search-box">
              ${icon('search', 16)}
              <input type="search" id="sup-search" class="form-control" placeholder="Search supplier name, trade, phone, ref #..." value="${escapeHtml(search)}" />
            </div>
            <select id="sup-type-filter" class="form-control filter-select">
              <option value="all">All Types</option>
              <option value="supplier" ${typeFilter === 'supplier' ? 'selected' : ''}>Material Suppliers</option>
              <option value="contractor" ${typeFilter === 'contractor' ? 'selected' : ''}>Contractors / Subcontractors</option>
            </select>
          </div>
        </div>

        <div class="table-container">
          ${
            ledgers.length === 0
              ? `<div class="empty-state" style="padding:36px;">
                  <div class="empty-state-icon">${icon('truck', 30)}</div>
                  <h3 class="empty-state-title">No suppliers or contractors yet</h3>
                  <p class="empty-state-desc">Add material suppliers or specialized subcontractors (electrical, plumbing, tile, grey structure) to track bills, advances, partial payouts, and due balances.</p>
                </div>`
              : `<table class="data-table">
                  <thead>
                    <tr>
                      <th>Ref #</th>
                      <th>Name &amp; Trade</th>
                      <th>Type</th>
                      <th>Contact</th>
                      <th class="num">Total Billed</th>
                      <th class="num">Paid / Advance</th>
                      <th class="num">Balance</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${ledgers
                      .map(({ supplier: s, bills, payments, totalBilled, totalPaid, outstandingBalance }) => `
                      <tr>
                        <td><span class="badge badge-neutral">${escapeHtml(s.refNo || '—')}</span></td>
                        <td>
                          <div class="fw-700">${escapeHtml(s.name)}</div>
                          <div class="fs-xs text-muted">${escapeHtml(s.tradeCategory || 'General')} ${renderCustomFieldsSummary(s.customFields)}</div>
                        </td>
                        <td><span class="badge ${s.type === 'contractor' ? 'badge-blue' : 'badge-warning'}">${escapeHtml(s.type === 'contractor' ? 'Contractor' : 'Supplier')}</span></td>
                        <td>
                          <div>${escapeHtml(s.contactPerson || '—')}</div>
                          <div class="fs-xs text-muted">${escapeHtml(s.phone || '')}</div>
                        </td>
                        <td class="num fw-700">${formatPKR(totalBilled)}</td>
                        <td class="num text-success fw-700">${formatPKR(totalPaid)}</td>
                        <td class="num fw-700 ${outstandingBalance > 0 ? 'text-danger' : 'text-success'}">
                          ${outstandingBalance < 0 ? `Advance ${formatPKR(Math.abs(outstandingBalance))}` : formatPKR(outstandingBalance)}
                        </td>
                        <td>
                          <div class="table-actions">
                            <button type="button" class="btn btn-secondary btn-sm sup-ledger-btn" data-id="${s.id}">Ledger (${bills.length + payments.length})</button>
                            <button type="button" class="btn btn-teal btn-sm sup-pay-btn" data-id="${s.id}">${icon('wallet', 14)} Pay</button>
                            <button type="button" class="btn btn-secondary btn-icon btn-sm sup-edit-btn" data-id="${s.id}" title="Edit">${icon('edit', 14)}</button>
                            <button type="button" class="btn btn-danger-soft btn-icon btn-sm sup-del-btn" data-id="${s.id}" title="Delete">${icon('trash', 14)}</button>
                          </div>
                        </td>
                      </tr>
                    `)
                      .join('')}
                  </tbody>
                </table>`
          }
        </div>
      </div>
    `;

    container.querySelector('#sup-search')?.addEventListener('input', (e) => {
      search = e.target.value;
      render();
      const inp = container.querySelector('#sup-search');
      if (inp) {
        inp.focus();
        inp.setSelectionRange(search.length, search.length);
      }
    });
    container.querySelector('#sup-type-filter')?.addEventListener('change', (e) => {
      typeFilter = e.target.value;
      render();
    });

    container.querySelector('#sup-add-btn')?.addEventListener('click', () => openSupplierFormModal(null, ctx));
    container.querySelector('#sup-add-bill-btn')?.addEventListener('click', () => openSupplierBillModal(null, null, ctx));
    container.querySelector('#sup-add-pay-btn')?.addEventListener('click', () => openSupplierPaymentModal(null, null, ctx));

    container.querySelectorAll('.sup-edit-btn').forEach((b) => {
      b.addEventListener('click', () => {
        const sup = state.suppliers.find((s) => s.id === b.dataset.id);
        if (sup) openSupplierFormModal(sup, ctx);
      });
    });
    container.querySelectorAll('.sup-pay-btn').forEach((b) => {
      b.addEventListener('click', () => openSupplierPaymentModal(b.dataset.id, null, ctx));
    });
    container.querySelectorAll('.sup-ledger-btn').forEach((b) => {
      b.addEventListener('click', () => {
        const sup = state.suppliers.find((s) => s.id === b.dataset.id);
        if (sup) openSupplierLedgerModal(sup, ctx);
      });
    });
    container.querySelectorAll('.sup-del-btn').forEach((b) => {
      b.addEventListener('click', async () => {
        const sup = state.suppliers.find((s) => s.id === b.dataset.id);
        if (!sup) return;
        const ok = await confirmDialog({
          title: 'Move Supplier to Recently Deleted?',
          message: `"${sup.name}" and their bills/payments will be moved to Recently Deleted where you can restore them anytime.`,
          danger: true,
        });
        if (ok) {
          await TrashRepo.moveSupplierToTrash(sup.id);
          showToast('Supplier moved to Recently Deleted.', 'info');
          await refresh();
        }
      });
    });
  };

  render();
}

export function openSupplierFormModal(existing = null, ctx) {
  const { t, refresh } = ctx;
  const isEdit = Boolean(existing);

  openModal({
    title: isEdit ? `Edit ${existing.name}` : t('addSupplier'),
    size: 'md',
    bodyHtml: `
      <form id="sup-form" class="form-grid">
        <div class="form-group">
          <label class="form-label">Profile Type <span class="req">*</span></label>
          <select name="type" class="form-control">
            <option value="supplier" ${!existing || existing.type === 'supplier' ? 'selected' : ''}>Material Supplier</option>
            <option value="contractor" ${existing?.type === 'contractor' ? 'selected' : ''}>Contractor / Subcontractor</option>
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">Name / Company <span class="req">*</span></label>
          <input type="text" name="name" class="form-control" required value="${escapeHtml(existing?.name || '')}" placeholder="e.g. Al-Madina Cement Depot" />
        </div>
        <div class="form-group">
          <label class="form-label">Trade / Supply Category</label>
          <input type="text" name="tradeCategory" class="form-control" value="${escapeHtml(existing?.tradeCategory || '')}" placeholder="e.g. Cement & Steel / Electrical Contractor" />
        </div>
        <div class="form-group">
          <label class="form-label">Contact Person</label>
          <input type="text" name="contactPerson" class="form-control" value="${escapeHtml(existing?.contactPerson || '')}" placeholder="e.g. Haji Rashid" />
        </div>
        <div class="form-group">
          <label class="form-label">Phone / WhatsApp</label>
          <input type="text" name="phone" class="form-control" value="${escapeHtml(existing?.phone || '')}" placeholder="03XX-XXXXXXX" />
        </div>
        <div class="form-group">
          <label class="form-label">Shop / Office Address</label>
          <input type="text" name="address" class="form-control" value="${escapeHtml(existing?.address || '')}" />
        </div>
        <div class="form-group form-span-2">
          <label class="form-label">Notes</label>
          <textarea name="notes" class="form-control" rows="2">${escapeHtml(existing?.notes || '')}</textarea>
        </div>
        ${renderCustomFieldsSection(existing?.customFields || [], t)}
      </form>
    `,
    footerHtml: `
      <button type="button" class="btn btn-secondary" id="sup-cancel">${escapeHtml(t('cancel'))}</button>
      <button type="submit" form="sup-form" class="btn btn-primary">${escapeHtml(t('save'))}</button>
    `,
    onMount: (backdrop, closeModal) => {
      backdrop.querySelector('#sup-cancel')?.addEventListener('click', closeModal);
      const readCustomFields = bindCustomFieldsEditor(backdrop.querySelector('#sup-form'));
      backdrop.querySelector('#sup-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const payload = {
          ...(existing || {}),
          type: fd.get('type'),
          name: fd.get('name'),
          tradeCategory: fd.get('tradeCategory'),
          contactPerson: fd.get('contactPerson'),
          phone: fd.get('phone'),
          address: fd.get('address'),
          notes: fd.get('notes'),
          customFields: readCustomFields(),
        };
        const check = validateSupplier(payload);
        if (!check.valid) {
          showToast(check.errors[0], 'error');
          return;
        }
        await SuppliersRepo.save(payload);
        closeModal();
        showToast(isEdit ? 'Supplier updated.' : 'Supplier added.', 'success');
        await refresh();
      });
    },
  });
}

export function openSupplierBillModal(defaultSupplierId = null, existing = null, ctx) {
  const { state, t, refresh } = ctx;
  const suppliers = state.suppliers || [];
  const projects = state.projects.filter((p) => p.status !== 'archived');

  if (!suppliers.length) {
    showToast('Please add a supplier or contractor first.', 'warning');
    return;
  }
  if (!projects.length) {
    showToast('Please create an active project first.', 'warning');
    return;
  }

  openModal({
    title: existing ? `Edit Bill ${existing.refNo}` : t('addSupplierBill'),
    size: 'md',
    bodyHtml: `
      <form id="sup-bill-form" class="form-grid">
        <div class="form-group">
          <label class="form-label">Supplier / Contractor <span class="req">*</span></label>
          <select name="supplierId" class="form-control" required>
            ${suppliers.map((s) => `<option value="${s.id}" ${(existing?.supplierId || defaultSupplierId) === s.id ? 'selected' : ''}>${escapeHtml(s.name)} (${escapeHtml(s.type)})</option>`).join('')}
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">Project <span class="req">*</span></label>
          <select name="projectId" class="form-control" required>
            ${projects.map((p) => `<option value="${p.id}" ${(existing?.projectId || projects[0].id) === p.id ? 'selected' : ''}>${escapeHtml(p.houseNumber)} — ${escapeHtml(p.name)}</option>`).join('')}
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">Bill / Work Description <span class="req">*</span></label>
          <input type="text" name="title" class="form-control" required value="${escapeHtml(existing?.title || '')}" placeholder="e.g. Phase-1 Electrical Wiring Contract" />
        </div>
        <div class="form-group">
          <label class="form-label">Vendor Bill / Invoice #</label>
          <input type="text" name="billNumber" class="form-control" value="${escapeHtml(existing?.billNumber || '')}" placeholder="INV-204" />
        </div>
        <div class="form-group">
          <label class="form-label">Bill Date <span class="req">*</span></label>
          <input type="date" name="date" class="form-control" required value="${escapeHtml(existing?.date || todayISO())}" />
        </div>
        <div class="form-group">
          <label class="form-label">Due Date</label>
          <input type="date" name="dueDate" class="form-control" value="${escapeHtml(existing?.dueDate || '')}" />
        </div>
        <div class="form-group">
          <label class="form-label">Total Bill Amount (PKR) <span class="req">*</span></label>
          <input type="number" name="totalAmount" class="form-control" min="1" step="0.01" required value="${existing?.totalAmount ?? ''}" />
        </div>
        <div class="form-group">
          <label class="form-label">Initial Payment Status</label>
          <select name="paymentStatus" id="sb-pay-status" class="form-control">
            <option value="unpaid" ${!existing || existing.paymentStatus === 'unpaid' ? 'selected' : ''}>Unpaid (Pay Later)</option>
            <option value="partial" ${existing?.paymentStatus === 'partial' ? 'selected' : ''}>Partial Paid Upfront</option>
            <option value="paid" ${existing?.paymentStatus === 'paid' ? 'selected' : ''}>Fully Paid</option>
          </select>
        </div>
        <div class="form-group" id="sb-paid-wrap" style="display:${existing?.paymentStatus === 'partial' ? 'flex' : 'none'};">
          <label class="form-label">Initial Paid Amount (PKR)</label>
          <input type="number" name="paidAmount" class="form-control" min="0" step="0.01" value="${existing?.paidAmount ?? 0}" />
        </div>
        <div class="form-group form-span-2">
          <label class="form-label">Notes</label>
          <textarea name="notes" class="form-control" rows="2">${escapeHtml(existing?.notes || '')}</textarea>
        </div>
        ${renderCustomFieldsSection(existing?.customFields || [], t)}
      </form>
    `,
    footerHtml: `
      <button type="button" class="btn btn-secondary" id="sb-cancel">${escapeHtml(t('cancel'))}</button>
      <button type="submit" form="sup-bill-form" class="btn btn-primary">${escapeHtml(t('save'))}</button>
    `,
    onMount: (backdrop, closeModal) => {
      backdrop.querySelector('#sb-cancel')?.addEventListener('click', closeModal);
      const statusSel = backdrop.querySelector('#sb-pay-status');
      const paidWrap = backdrop.querySelector('#sb-paid-wrap');
      statusSel?.addEventListener('change', () => {
        paidWrap.style.display = statusSel.value === 'partial' ? 'flex' : 'none';
      });
      const readCustomFields = bindCustomFieldsEditor(backdrop.querySelector('#sup-bill-form'));

      backdrop.querySelector('#sup-bill-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const payload = {
          ...(existing || {}),
          supplierId: fd.get('supplierId'),
          projectId: fd.get('projectId'),
          title: fd.get('title'),
          billNumber: fd.get('billNumber'),
          date: fd.get('date'),
          dueDate: fd.get('dueDate'),
          totalAmount: Number(fd.get('totalAmount') || 0),
          paymentStatus: fd.get('paymentStatus'),
          paidAmount: Number(fd.get('paidAmount') || 0),
          notes: fd.get('notes'),
          customFields: readCustomFields(),
        };
        const check = validateSupplierBill(payload);
        if (!check.valid) {
          showToast(check.errors[0], 'error');
          return;
        }
        const dupes = findPotentialDuplicates('supplier_bill', payload, state);
        if (dupes.length > 0) {
          const proceed = await confirmDialog({
            title: t('duplicateDetected'),
            message: `A similar bill already exists (${dupes[0].label}). Save anyway?`,
            confirmLabel: 'Save Anyway',
          });
          if (!proceed) return;
        }
        await SupplierBillsRepo.save(payload);
        closeModal();
        showToast('Vendor bill saved.', 'success');
        await refresh();
      });
    },
  });
}

export function openSupplierPaymentModal(defaultSupplierId = null, existing = null, ctx) {
  const { state, t, refresh } = ctx;
  const suppliers = state.suppliers || [];
  const projects = state.projects || [];
  const cfg = getCustomConfig(state);

  if (!suppliers.length) {
    showToast('Please add a supplier or contractor first.', 'warning');
    return;
  }

  openModal({
    title: existing ? `Edit Payout ${existing.refNo}` : t('recordSupplierPayment'),
    size: 'md',
    bodyHtml: `
      <form id="sup-pay-form" class="form-grid">
        <div class="form-group">
          <label class="form-label">Supplier / Contractor <span class="req">*</span></label>
          <select name="supplierId" id="sp-sup-sel" class="form-control" required>
            ${suppliers.map((s) => `<option value="${s.id}" ${(existing?.supplierId || defaultSupplierId) === s.id ? 'selected' : ''}>${escapeHtml(s.name)}</option>`).join('')}
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">Related Project (Optional)</label>
          <select name="projectId" class="form-control">
            <option value="">General / Portfolio</option>
            ${projects.map((p) => `<option value="${p.id}" ${existing?.projectId === p.id ? 'selected' : ''}>${escapeHtml(p.houseNumber)} — ${escapeHtml(p.name)}</option>`).join('')}
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">Payment Type</label>
          <select name="paymentType" class="form-control">
            <option value="partial" ${!existing || existing.paymentType === 'partial' ? 'selected' : ''}>Partial Payment</option>
            <option value="advance" ${existing?.paymentType === 'advance' ? 'selected' : ''}>Advance Payment</option>
            <option value="settlement" ${existing?.paymentType === 'settlement' ? 'selected' : ''}>Final Settlement</option>
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">Amount (PKR) <span class="req">*</span></label>
          <input type="number" name="amount" class="form-control" min="1" step="0.01" required value="${existing?.amount ?? ''}" />
        </div>
        <div class="form-group">
          <label class="form-label">Payment Date <span class="req">*</span></label>
          <input type="date" name="paymentDate" class="form-control" required value="${escapeHtml(existing?.paymentDate || todayISO())}" />
        </div>
        <div class="form-group">
          <label class="form-label">Payment Method</label>
          <select name="paymentMethod" class="form-control">
            ${cfg.paymentMethods.map((m) => `<option value="${m.id}" ${(existing?.paymentMethod || 'cash') === m.id ? 'selected' : ''}>${escapeHtml(resolveConfigLabel(state, 'paymentMethods', m.id, t))}</option>`).join('')}
          </select>
        </div>
        <div class="form-group form-span-2">
          <label class="form-label">Notes / Cheque / Reference Details</label>
          <input type="text" name="notes" class="form-control" value="${escapeHtml(existing?.notes || '')}" placeholder="e.g. Bank IBFT #8821 / Advance for grey structure" />
        </div>
      </form>
    `,
    footerHtml: `
      <button type="button" class="btn btn-secondary" id="sp-cancel">${escapeHtml(t('cancel'))}</button>
      <button type="submit" form="sup-pay-form" class="btn btn-teal">${escapeHtml(t('save'))}</button>
    `,
    onMount: (backdrop, closeModal) => {
      backdrop.querySelector('#sp-cancel')?.addEventListener('click', closeModal);
      const idempotencyKey = existing?.idempotencyKey || generateId('spkey');
      backdrop.querySelector('#sup-pay-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const payload = {
          ...(existing || {}),
          supplierId: fd.get('supplierId'),
          projectId: fd.get('projectId') || null,
          paymentType: fd.get('paymentType'),
          amount: Number(fd.get('amount') || 0),
          paymentDate: fd.get('paymentDate'),
          paymentMethod: fd.get('paymentMethod'),
          notes: fd.get('notes'),
          idempotencyKey,
        };
        const check = validateSupplierPayment(payload);
        if (!check.valid) {
          showToast(check.errors[0], 'error');
          return;
        }
        const dupes = findPotentialDuplicates('supplier_payment', payload, state);
        if (dupes.length > 0) {
          const proceed = await confirmDialog({
            title: t('duplicateDetected'),
            message: `A similar payout exists (${dupes[0].label}). Record anyway?`,
            confirmLabel: 'Save Anyway',
          });
          if (!proceed) return;
        }
        await SupplierPaymentsRepo.save(payload);
        closeModal();
        showToast('Supplier payout recorded.', 'success');
        await refresh();
      });
    },
  });
}

function openSupplierLedgerModal(supplier, ctx) {
  const { state, refresh } = ctx;
  const ledger = computeSupplierFinance(supplier, state);
  const projMap = new Map(state.projects.map((p) => [p.id, `${p.houseNumber} — ${p.name}`]));

  const entries = [
    ...ledger.materials.map((m) => ({
      id: m.id,
      date: m.purchaseDate,
      kind: 'Material Purchase',
      refNo: m.refNo || m.billNumber || '—',
      title: `${m.name} (${m.quantity} ${m.unit})`,
      project: projMap.get(m.projectId) || '—',
      debit: m.totalPrice,
      credit: m.paymentStatus === 'paid' ? m.totalPrice : m.paymentStatus === 'partial' ? m.paidAmount : 0,
      source: 'material',
    })),
    ...ledger.bills.map((b) => ({
      id: b.id,
      date: b.date,
      kind: 'Vendor Bill',
      refNo: b.refNo || b.billNumber || '—',
      title: b.title,
      project: projMap.get(b.projectId) || '—',
      debit: b.totalAmount,
      credit: b.paymentStatus === 'paid' ? b.totalAmount : b.paymentStatus === 'partial' ? b.paidAmount : 0,
      source: 'bill',
    })),
    ...ledger.payments.map((p) => ({
      id: p.id,
      date: p.paymentDate,
      kind: `Payout (${p.paymentType})`,
      refNo: p.refNo || '—',
      title: p.notes || p.paymentMethod,
      project: projMap.get(p.projectId) || 'Portfolio',
      debit: 0,
      credit: p.amount,
      source: 'payment',
    })),
  ].sort((a, b) => (b.date || '').localeCompare(a.date || ''));

  openModal({
    title: `${supplier.name} — Statement (${supplier.refNo || ''})`,
    size: 'lg',
    bodyHtml: `
      <div class="kpi-grid" style="margin-bottom:14px;">
        <div class="kpi-card tone-navy"><div class="kpi-label">Total Billed</div><div class="kpi-value num">${formatPKR(ledger.totalBilled)}</div></div>
        <div class="kpi-card tone-success"><div class="kpi-label">Total Paid</div><div class="kpi-value num">${formatPKR(ledger.totalPaid)}</div></div>
        <div class="kpi-card ${ledger.outstandingBalance > 0 ? 'tone-danger' : 'tone-success'}"><div class="kpi-label">Net Balance</div><div class="kpi-value num">${formatPKR(ledger.outstandingBalance)}</div></div>
      </div>

      <div class="table-container">
        ${
          entries.length === 0
            ? `<div class="empty-state" style="padding:24px;"><p>No bills or payments linked to this vendor yet.</p></div>`
            : `<table class="data-table">
                <thead>
                  <tr><th>Date</th><th>Ref #</th><th>Type</th><th>Description</th><th>Project</th><th class="num">Billed</th><th class="num">Paid</th><th></th></tr>
                </thead>
                <tbody>
                  ${entries
                    .map(
                      (e) => `
                    <tr>
                      <td>${formatDate(e.date)}</td>
                      <td><span class="badge badge-neutral">${escapeHtml(e.refNo)}</span></td>
                      <td>${escapeHtml(e.kind)}</td>
                      <td>${escapeHtml(e.title)}</td>
                      <td>${escapeHtml(e.project)}</td>
                      <td class="num">${e.debit ? formatPKR(e.debit) : '—'}</td>
                      <td class="num text-success">${e.credit ? formatPKR(e.credit) : '—'}</td>
                      <td>
                        ${
                          e.source === 'bill' || e.source === 'payment'
                            ? `<button type="button" class="btn btn-danger-soft btn-icon btn-sm ledger-del-btn" data-src="${e.source}" data-id="${e.id}">${icon('trash', 13)}</button>`
                            : ''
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
    `,
    footerHtml: `
      <button type="button" class="btn btn-secondary" id="sl-print">${icon('printer', 15)} Print Statement</button>
      <button type="button" class="btn btn-primary" id="sl-close">Close</button>
    `,
    onMount: (backdrop, closeModal) => {
      backdrop.querySelector('#sl-close')?.addEventListener('click', closeModal);
      backdrop.querySelector('#sl-print')?.addEventListener('click', () => {
        printStructuredSheet({
          title: 'Supplier / Contractor Account Statement',
          subtitle: `${supplier.name} (${supplier.type.toUpperCase()})`,
          refNo: supplier.refNo,
          metaRows: [
            ['Contact Person', supplier.contactPerson || '—'],
            ['Phone', supplier.phone || '—'],
            ['Trade Category', supplier.tradeCategory || '—'],
            ['Total Billed', formatPKR(ledger.totalBilled)],
            ['Total Paid / Advances', formatPKR(ledger.totalPaid)],
            ['Net Outstanding Balance', formatPKR(ledger.outstandingBalance)],
          ],
          tableHeaders: ['Date', 'Ref #', 'Type', 'Description', 'Project', 'Billed', 'Paid'],
          tableRows: entries.map((e) => [
            formatDate(e.date),
            e.refNo,
            e.kind,
            e.title,
            e.project,
            e.debit ? formatPKR(e.debit) : '—',
            e.credit ? formatPKR(e.credit) : '—',
          ]),
          totalsRow: ['TOTALS', '', '', '', '', formatPKR(ledger.totalBilled), formatPKR(ledger.totalPaid)],
        });
      });

      backdrop.querySelectorAll('.ledger-del-btn').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const ok = await confirmDialog({
            title: 'Move Record to Recently Deleted?',
            message: 'This bill or payout will be moved to Recently Deleted.',
            danger: true,
          });
          if (!ok) return;
          if (btn.dataset.src === 'bill') await TrashRepo.moveSupplierBillToTrash(btn.dataset.id);
          else if (btn.dataset.src === 'payment') await TrashRepo.moveSupplierPaymentToTrash(btn.dataset.id);
          closeModal();
          showToast('Moved to Recently Deleted.', 'info');
          await refresh();
        });
      });
    },
  });
}
