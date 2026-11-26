/* ==========================================================================
   CONSTRUCT PRO — Stage 8: Daily Site Expense Management
   ========================================================================== */

import { icon } from '../components/icons.js';
import { openModal, confirmDialog } from '../components/modal.js';
import { showToast } from '../components/toast.js';
import { mountAttachmentUploader, openLightbox } from '../components/file-preview.js';
import { ExpensesRepo, TrashRepo } from '../database/repositories.js';
import { validateExpense, findPotentialDuplicates } from '../utils/validators.js';
import { escapeHtml, formatDate, formatDateTime, formatPKR, roundMoney, todayISO } from '../utils/formatters.js';
import { getCustomConfig, resolveConfigLabel, renderCustomFieldsSection, bindCustomFieldsEditor } from '../utils/config-helper.js';
import { printExpenseVoucher } from '../reports/print-view.js';

export const EXPENSE_CATEGORIES = [
  'transportation',
  'food',
  'water',
  'electricity',
  'machinery',
  'equipment_rental',
  'contractor',
  'government_fees',
  'miscellaneous',
];

export function openExpenseModal({ existing = null, defaultProjectId = '', state, t, onSaved } = {}) {
  const projects = (state.projects || []).filter((p) => p.status !== 'archived' || p.id === existing?.projectId);
  if (!projects.length) {
    showToast({ type: 'warning', title: 'No Project Found', message: 'Please create a construction project first.' });
    return;
  }

  const cfg = getCustomConfig(state);
  const selectedProjId = existing?.projectId || defaultProjectId || projects[0].id;
  const existingAtt = existing?.attachmentId
    ? (state.attachments || []).find((a) => a.id === existing.attachmentId) || null
    : null;

  const bodyHtml = `
    <form id="expense-form" class="form-grid" novalidate>
      <div class="form-group form-span-2">
        <label class="form-label">${escapeHtml(t('project'))} <span class="req">*</span></label>
        <select name="projectId" class="form-control" required>
          ${projects.map((p) => `<option value="${escapeHtml(p.id)}" ${p.id === selectedProjId ? 'selected' : ''}>${escapeHtml(p.houseNumber)} — ${escapeHtml(p.name)}</option>`).join('')}
        </select>
      </div>

      <div class="form-group">
        <label class="form-label">${escapeHtml(t('expenseDate'))} <span class="req">*</span></label>
        <input type="date" name="date" class="form-control" value="${escapeHtml(existing?.date || todayISO())}" required />
      </div>

      <div class="form-group">
        <label class="form-label">${escapeHtml(t('category'))} <span class="req">*</span></label>
        <select name="category" class="form-control" required>
          ${cfg.expenseCategories.map((c) => `<option value="${escapeHtml(c.id)}" ${existing?.category === c.id ? 'selected' : ''}>${escapeHtml(resolveConfigLabel(state, 'expenseCategories', c.id, t))}</option>`).join('')}
        </select>
      </div>

      <div class="form-group form-span-2">
        <label class="form-label">${escapeHtml(t('description'))} <span class="req">*</span></label>
        <input type="text" name="description" class="form-control" placeholder="e.g. Water tanker delivery / Shuttering rental" value="${escapeHtml(existing?.description || '')}" required />
      </div>

      <div class="form-group">
        <label class="form-label">${escapeHtml(t('amount'))} (PKR) <span class="req">*</span></label>
        <input type="number" name="amount" class="form-control" min="1" step="any" placeholder="3500" value="${escapeHtml(existing?.amount ?? '')}" required />
      </div>

      <div class="form-group">
        <label class="form-label">${escapeHtml(t('paymentMethod'))}</label>
        <select name="paymentMethod" class="form-control">
          ${cfg.paymentMethods.map((m) => `<option value="${escapeHtml(m.id)}" ${(existing?.paymentMethod || 'cash') === m.id ? 'selected' : ''}>${escapeHtml(resolveConfigLabel(state, 'paymentMethods', m.id, t))}</option>`).join('')}
        </select>
      </div>

      <div class="form-group form-span-2">
        <label class="form-label">${escapeHtml(t('notes'))}</label>
        <textarea name="notes" class="form-control" rows="2">${escapeHtml(existing?.notes || '')}</textarea>
      </div>

      ${renderCustomFieldsSection(existing?.customFields || [], t)}
      <div class="form-span-2" id="exp-receipt-uploader"></div>
      ${existing?.refNo || existing?.updatedAt ? `<div class="form-span-2 fs-xs text-muted">${existing?.refNo ? `<strong>${escapeHtml(t('refNo'))}:</strong> ${escapeHtml(existing.refNo)} · ` : ''}${existing?.updatedAt ? `${escapeHtml(t('lastModified'))}: <strong>${escapeHtml(formatDateTime(existing.updatedAt))}</strong>` : ''}</div>` : ''}
    </form>
  `;

  const footerHtml = `
    <button type="button" class="btn btn-secondary" data-modal-close>${escapeHtml(t('cancel'))}</button>
    <button type="submit" form="expense-form" class="btn btn-primary" id="save-exp-btn">${icon('check', 16)} ${escapeHtml(t('save'))}</button>
  `;

  openModal({
    title: existing ? `${t('edit')} — ${existing.description}` : t('addDailyExpense'),
    bodyHtml,
    footerHtml,
    onMount: (modalEl, close) => {
      const uploader = mountAttachmentUploader(modalEl.querySelector('#exp-receipt-uploader'), {
        existingAttachment: existingAtt,
        label: t('attachReceipt'),
        type: 'receipt',
      });

      const form = modalEl.querySelector('#expense-form');
      const saveBtn = modalEl.querySelector('#save-exp-btn');
      const readCustomFields = bindCustomFieldsEditor(form);

      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(form);
        const payload = {
          id: existing?.id,
          projectId: fd.get('projectId'),
          date: fd.get('date'),
          category: fd.get('category'),
          description: fd.get('description'),
          amount: Number(fd.get('amount')),
          paymentMethod: fd.get('paymentMethod'),
          notes: fd.get('notes'),
          customFields: readCustomFields(),
        };

        const check = validateExpense(payload);
        if (!check.valid) {
          showToast({ type: 'error', title: 'Validation Error', message: check.errors[0] });
          return;
        }

        const dupes = findPotentialDuplicates('expense', payload, state);
        if (dupes.length > 0) {
          const proceed = await confirmDialog({
            title: t('duplicateDetected'),
            message: `A matching expense already exists (${dupes[0].label}). Save anyway?`,
            confirmLabel: 'Save Anyway',
            cancelLabel: t('cancel'),
          });
          if (!proceed) return;
        }

        saveBtn.disabled = true;
        try {
          const saved = await ExpensesRepo.save(payload);
          const attId = await uploader.persistAttachment({
            projectId: saved.projectId,
            linkedEntityType: 'expense',
            linkedEntityId: saved.id,
            caption: `Expense: ${saved.description}`,
          });
          if (attId !== saved.attachmentId) {
            await ExpensesRepo.save({ ...saved, attachmentId: attId });
          }
          close();
          showToast({ type: 'success', title: 'Expense saved', message: formatPKR(saved.amount) });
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

let expFilter = { query: '', projectId: 'all', category: 'all', sort: 'newest' };

export function renderExpensesPage(container, ctx) {
  const { state, t, refreshData } = ctx;
  const projectMap = new Map(state.projects.map((p) => [p.id, p]));
  const attachmentMap = new Map(state.attachments.map((a) => [a.id, a]));

  const renderTable = () => {
    const q = expFilter.query.trim().toLowerCase();
    const list = state.expenses.filter((e) => {
      if (expFilter.projectId !== 'all' && e.projectId !== expFilter.projectId) return false;
      if (expFilter.category !== 'all' && e.category !== expFilter.category) return false;
      if (!q) return true;
      return `${e.refNo || ''} ${e.description} ${e.notes} ${e.category}`.toLowerCase().includes(q);
    });

    list.sort((a, b) => {
      if (expFilter.sort === 'oldest') return (a.date || '').localeCompare(b.date || '');
      if (expFilter.sort === 'amount_desc') return b.amount - a.amount;
      if (expFilter.sort === 'amount_asc') return a.amount - b.amount;
      return (b.date || '').localeCompare(a.date || '') || (b.createdAt || '').localeCompare(a.createdAt || '');
    });

    const totalSum = list.reduce((s, e) => roundMoney(s + roundMoney(e.amount)), 0);
    const today = todayISO();
    const todaySum = list.filter((e) => e.date === today).reduce((s, e) => roundMoney(s + roundMoney(e.amount)), 0);

    container.querySelector('#exp-kpi-row').innerHTML = `
      <div class="kpi-card tone-warning">
        <div class="kpi-label">${escapeHtml(t('otherExpenses'))}</div>
        <div class="kpi-value num">${escapeHtml(formatPKR(totalSum))}</div>
        <div class="kpi-meta">${list.length} transactions</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">${escapeHtml(t('dailySpend'))}</div>
        <div class="kpi-value num">${escapeHtml(formatPKR(todaySum))}</div>
      </div>
    `;

    const area = container.querySelector('#exp-table-area');
    if (!list.length) {
      area.innerHTML = `
        <div class="empty-state">
          <div class="empty-state-icon">${icon('expenses', 26)}</div>
          <h3 class="empty-state-title">${escapeHtml(t('noRecords'))}</h3>
          <p class="empty-state-desc">${escapeHtml(t('dailyExpensesDesc'))}</p>
          <button type="button" class="btn btn-primary" id="exp-empty-add">${icon('plus', 16)} ${escapeHtml(t('addDailyExpense'))}</button>
        </div>
      `;
      area.querySelector('#exp-empty-add')?.addEventListener('click', () => openExpenseModal({ state, t, onSaved: refreshData }));
      return;
    }

    area.innerHTML = `
      <div class="table-container">
        <table class="data-table">
          <thead>
            <tr>
              <th>${escapeHtml(t('date'))}</th>
              <th>${escapeHtml(t('category'))}</th>
              <th>${escapeHtml(t('description'))}</th>
              <th>${escapeHtml(t('project'))}</th>
              <th>${escapeHtml(t('paymentMethod'))}</th>
              <th class="num">${escapeHtml(t('amount'))}</th>
              <th>${escapeHtml(t('receipt'))}</th>
              <th>${escapeHtml(t('actions'))}</th>
            </tr>
          </thead>
          <tbody>
            ${list.map((e) => {
              const proj = projectMap.get(e.projectId);
              const att = e.attachmentId ? attachmentMap.get(e.attachmentId) : null;
              return `
                <tr>
                  <td>${escapeHtml(formatDate(e.date, ctx.lang))}</td>
                  <td><span class="badge badge-neutral">${escapeHtml(resolveConfigLabel(state, 'expenseCategories', e.category, t))}</span></td>
                  <td>
                    <div class="fw-600">${escapeHtml(e.description)} ${e.refNo ? `<span class="badge badge-neutral fs-xs">${escapeHtml(e.refNo)}</span>` : ''}</div>
                    ${e.notes ? `<div class="fs-xs text-muted">${escapeHtml(e.notes)}</div>` : ''}
                  </td>
                  <td>${escapeHtml(proj?.houseNumber || '—')}</td>
                  <td>${escapeHtml(resolveConfigLabel(state, 'paymentMethods', e.paymentMethod || 'cash', t))}</td>
                  <td class="num fw-700">${escapeHtml(formatPKR(e.amount))}</td>
                  <td>
                    ${att ? `<button type="button" class="receipt-thumb-btn" data-view-att="${escapeHtml(att.id)}"><img src="${att.thumbnailUrl || att.dataUrl}" alt="Receipt" /></button>` : '—'}
                  </td>
                  <td>
                    <div class="table-actions">
                      <button type="button" class="btn btn-secondary btn-icon btn-sm" data-print-exp="${escapeHtml(e.id)}" title="${escapeHtml(t('printVoucher'))}">${icon('printer', 14)}</button>
                      <button type="button" class="btn btn-secondary btn-icon btn-sm" data-edit-exp="${escapeHtml(e.id)}">${icon('edit', 14)}</button>
                      <button type="button" class="btn btn-danger-soft btn-icon btn-sm" data-del-exp="${escapeHtml(e.id)}">${icon('trash', 14)}</button>
                    </div>
                  </td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>
    `;

    area.querySelectorAll('[data-view-att]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const att = attachmentMap.get(btn.dataset.viewAtt);
        if (att) openLightbox(att);
      });
    });

    area.querySelectorAll('[data-print-exp]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const exp = state.expenses.find((x) => x.id === btn.dataset.printExp);
        if (exp) printExpenseVoucher(exp, projectMap.get(exp.projectId), t);
      });
    });

    area.querySelectorAll('[data-edit-exp]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const exp = state.expenses.find((x) => x.id === btn.dataset.editExp);
        if (exp) openExpenseModal({ existing: exp, state, t, onSaved: refreshData });
      });
    });

    area.querySelectorAll('[data-del-exp]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const exp = state.expenses.find((x) => x.id === btn.dataset.delExp);
        if (!exp) return;
        const ok = await confirmDialog({
          title: t('confirmDelete'),
          message: `Move expense "${exp.description}" (${formatPKR(exp.amount)}) to Recently Deleted?`,
          confirmLabel: t('delete'),
          cancelLabel: t('cancel'),
        });
        if (!ok) return;
        const trashEntry = await TrashRepo.moveExpenseToTrash(exp.id);
        await refreshData();
        showToast({
          type: 'info',
          title: 'Expense moved to Recently Deleted',
          message: exp.description,
          actionLabel: trashEntry ? t('undo') : '',
          onAction: trashEntry ? async () => { await TrashRepo.restore(trashEntry.id); await refreshData(); } : null,
        });
      });
    });
  };

  container.innerHTML = `
    <div class="section-stack page-enter">
      <div class="page-header">
        <div>
          <h1 class="page-header-title">${escapeHtml(t('dailyExpenses'))}</h1>
          <p class="page-header-desc">${escapeHtml(t('dailyExpensesDesc'))}</p>
        </div>
        <div class="page-header-actions">
          <button type="button" class="btn btn-primary" id="add-exp-btn">${icon('plus', 17)} ${escapeHtml(t('addDailyExpense'))}</button>
        </div>
      </div>

      <div class="kpi-grid" id="exp-kpi-row"></div>

      <div class="toolbar">
        <div class="toolbar-group">
          <div class="search-box">
            ${icon('search', 16)}
            <input type="search" class="form-control" id="exp-search" placeholder="${escapeHtml(t('search'))}" value="${escapeHtml(expFilter.query)}" />
          </div>
          <select class="form-control filter-select" id="exp-proj-filter">
            <option value="all">${escapeHtml(t('allProjects'))}</option>
            ${state.projects.map((p) => `<option value="${escapeHtml(p.id)}" ${expFilter.projectId === p.id ? 'selected' : ''}>${escapeHtml(p.houseNumber)} · ${escapeHtml(p.name)}</option>`).join('')}
          </select>
          <select class="form-control filter-select" id="exp-cat-filter">
            <option value="all">${escapeHtml(t('allCategories'))}</option>
            ${getCustomConfig(state).expenseCategories.map((c) => `<option value="${escapeHtml(c.id)}" ${expFilter.category === c.id ? 'selected' : ''}>${escapeHtml(resolveConfigLabel(state, 'expenseCategories', c.id, t))}</option>`).join('')}
          </select>
          <select class="form-control filter-select" id="exp-sort">
            <option value="newest" ${expFilter.sort === 'newest' ? 'selected' : ''}>${escapeHtml(t('newestFirst'))}</option>
            <option value="oldest" ${expFilter.sort === 'oldest' ? 'selected' : ''}>${escapeHtml(t('oldestFirst'))}</option>
            <option value="amount_desc" ${expFilter.sort === 'amount_desc' ? 'selected' : ''}>${escapeHtml(t('highestAmount'))}</option>
            <option value="amount_asc" ${expFilter.sort === 'amount_asc' ? 'selected' : ''}>${escapeHtml(t('lowestAmount'))}</option>
          </select>
        </div>
      </div>

      <div id="exp-table-area"></div>
    </div>
  `;

  container.querySelector('#add-exp-btn').addEventListener('click', () => openExpenseModal({ state, t, onSaved: refreshData }));
  container.querySelector('#exp-search').addEventListener('input', (e) => { expFilter.query = e.target.value; renderTable(); });
  container.querySelector('#exp-proj-filter').addEventListener('change', (e) => { expFilter.projectId = e.target.value; renderTable(); });
  container.querySelector('#exp-cat-filter').addEventListener('change', (e) => { expFilter.category = e.target.value; renderTable(); });
  container.querySelector('#exp-sort').addEventListener('change', (e) => { expFilter.sort = e.target.value; renderTable(); });

  renderTable();
}
