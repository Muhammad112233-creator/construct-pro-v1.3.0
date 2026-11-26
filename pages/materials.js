/* ==========================================================================
   CONSTRUCT PRO — Stage 6: Construction Material Management
   ========================================================================== */

import { icon } from '../components/icons.js';
import { openModal, confirmDialog } from '../components/modal.js';
import { showToast } from '../components/toast.js';
import { mountAttachmentUploader, openLightbox } from '../components/file-preview.js';
import { MaterialsRepo, TrashRepo } from '../database/repositories.js';
import { validateMaterial, findPotentialDuplicates } from '../utils/validators.js';
import { escapeHtml, formatDate, formatDateTime, formatNumber, formatPKR, roundMoney, todayISO } from '../utils/formatters.js';
import { getCustomConfig, resolveConfigLabel, renderCustomFieldsSection, bindCustomFieldsEditor } from '../utils/config-helper.js';
import { printMaterialVoucher } from '../reports/print-view.js';

export const MATERIAL_CATEGORIES = [
  'cement', 'sand', 'gravel', 'steel', 'bricks',
  'paint', 'tiles', 'electrical', 'plumbing', 'wood', 'other',
];

export const MATERIAL_UNITS = [
  'bags', 'tons', 'cuft', 'trolley', 'dumper', 'pieces', 'liters', 'gallons', 'sqft', 'meters', 'bundles', 'units',
];

export function openMaterialModal({ existing = null, defaultProjectId = '', state, t, onSaved } = {}) {
  const projects = (state.projects || []).filter((p) => p.status !== 'archived' || p.id === existing?.projectId);
  if (!projects.length) {
    showToast({ type: 'warning', title: 'No Project Found', message: 'Please create a construction project first.' });
    return;
  }

  const cfg = getCustomConfig(state);
  const suppliers = state.suppliers || [];
  const selectedProjId = existing?.projectId || defaultProjectId || projects[0].id;
  const existingAtt = existing?.attachmentId
    ? (state.attachments || []).find((a) => a.id === existing.attachmentId) || null
    : null;

  const initialTotal = roundMoney((existing?.quantity || 0) * (existing?.unitPrice || 0));

  const bodyHtml = `
    <form id="material-form" class="form-grid" novalidate>
      <div class="form-group form-span-2">
        <label class="form-label">${escapeHtml(t('project'))} <span class="req">*</span></label>
        <select name="projectId" class="form-control" required>
          ${projects.map((p) => `<option value="${escapeHtml(p.id)}" ${p.id === selectedProjId ? 'selected' : ''}>${escapeHtml(p.houseNumber)} — ${escapeHtml(p.name)}</option>`).join('')}
        </select>
      </div>

      <div class="form-group">
        <label class="form-label">${escapeHtml(t('materialName'))} <span class="req">*</span></label>
        <input type="text" name="name" class="form-control" placeholder="e.g. DG Khan OPC Cement" value="${escapeHtml(existing?.name || '')}" required />
      </div>

      <div class="form-group">
        <label class="form-label">${escapeHtml(t('materialCategory'))}</label>
        <select name="category" class="form-control">
          ${cfg.materialCategories.map((c) => `<option value="${escapeHtml(c.id)}" ${existing?.category === c.id ? 'selected' : ''}>${escapeHtml(resolveConfigLabel(state, 'materialCategories', c.id, t))}</option>`).join('')}
        </select>
      </div>

      <div class="form-group">
        <label class="form-label">${escapeHtml(t('quantity'))} <span class="req">*</span></label>
        <input type="number" name="quantity" id="mat-qty" class="form-control" min="0.01" step="any" placeholder="100" value="${escapeHtml(existing?.quantity ?? '')}" required />
      </div>

      <div class="form-group">
        <label class="form-label">${escapeHtml(t('unit'))}</label>
        <select name="unit" class="form-control">
          ${cfg.materialUnits.map((u) => `<option value="${escapeHtml(u.id)}" ${existing?.unit === u.id ? 'selected' : ''}>${escapeHtml(u.customLabel || u.label)}</option>`).join('')}
        </select>
      </div>

      <div class="form-group">
        <label class="form-label">${escapeHtml(t('unitPrice'))} <span class="req">*</span></label>
        <input type="number" name="unitPrice" id="mat-unit-price" class="form-control" min="0" step="any" placeholder="1350" value="${escapeHtml(existing?.unitPrice ?? '')}" required />
      </div>

      <div class="form-group">
        <label class="form-label">${escapeHtml(t('purchaseDate'))} <span class="req">*</span></label>
        <input type="date" name="purchaseDate" class="form-control" value="${escapeHtml(existing?.purchaseDate || todayISO())}" required />
      </div>

      <div class="form-span-2 calculated-banner">
        <span class="fw-600 fs-sm">${escapeHtml(t('totalPrice'))} (Qty × Unit Price)</span>
        <strong class="fs-lg num" id="mat-live-total">${escapeHtml(formatPKR(initialTotal))}</strong>
      </div>

      <div class="form-group">
        <label class="form-label">Registered Supplier (Optional)</label>
        <select name="supplierId" id="mat-sup-sel" class="form-control">
          <option value="">— Custom / Walk-in Vendor —</option>
          ${suppliers.map((s) => `<option value="${escapeHtml(s.id)}" ${existing?.supplierId === s.id ? 'selected' : ''}>${escapeHtml(s.name)} (${escapeHtml(s.type)})</option>`).join('')}
        </select>
      </div>

      <div class="form-group">
        <label class="form-label">${escapeHtml(t('supplierName'))}</label>
        <input type="text" name="supplier" id="mat-sup-name" class="form-control" placeholder="Shop / Vendor name" value="${escapeHtml(existing?.supplier || '')}" />
      </div>

      <div class="form-group">
        <label class="form-label">Bill / Invoice #</label>
        <input type="text" name="billNumber" class="form-control" placeholder="e.g. INV-402" value="${escapeHtml(existing?.billNumber || '')}" />
      </div>

      <div class="form-group">
        <label class="form-label">${escapeHtml(t('paymentStatus'))}</label>
        <select name="paymentStatus" id="mat-pay-status" class="form-control">
          <option value="paid" ${!existing || existing?.paymentStatus === 'paid' ? 'selected' : ''}>${escapeHtml(t('paid'))}</option>
          <option value="partial" ${existing?.paymentStatus === 'partial' ? 'selected' : ''}>${escapeHtml(t('partial'))}</option>
          <option value="unpaid" ${existing?.paymentStatus === 'unpaid' ? 'selected' : ''}>${escapeHtml(t('unpaid'))}</option>
        </select>
      </div>

      <div class="form-group">
        <label class="form-label">${escapeHtml(t('paymentMethod'))}</label>
        <select name="paymentMethod" class="form-control">
          ${cfg.paymentMethods.map((m) => `<option value="${escapeHtml(m.id)}" ${(existing?.paymentMethod || 'cash') === m.id ? 'selected' : ''}>${escapeHtml(resolveConfigLabel(state, 'paymentMethods', m.id, t))}</option>`).join('')}
        </select>
      </div>

      <div class="form-group" id="mat-partial-wrap" style="display:${existing?.paymentStatus === 'partial' ? 'flex' : 'none'};">
        <label class="form-label">${escapeHtml(t('paidAmount'))}</label>
        <input type="number" name="paidAmount" class="form-control" min="0" step="any" value="${escapeHtml(existing?.paidAmount ?? '')}" />
      </div>

      <div class="form-group form-span-2">
        <label class="form-label">${escapeHtml(t('description'))}</label>
        <input type="text" name="description" class="form-control" placeholder="Batch, grade, or site usage..." value="${escapeHtml(existing?.description || '')}" />
      </div>

      <div class="form-group form-span-2">
        <label class="form-label">${escapeHtml(t('notes'))}</label>
        <textarea name="notes" class="form-control" rows="2">${escapeHtml(existing?.notes || '')}</textarea>
      </div>

      ${renderCustomFieldsSection(existing?.customFields || [], t)}
      <div class="form-span-2" id="mat-receipt-uploader"></div>
      ${existing?.refNo || existing?.updatedAt ? `<div class="form-span-2 fs-xs text-muted">${existing?.refNo ? `<strong>${escapeHtml(t('refNo'))}:</strong> ${escapeHtml(existing.refNo)} · ` : ''}${existing?.updatedAt ? `${escapeHtml(t('lastModified'))}: <strong>${escapeHtml(formatDateTime(existing.updatedAt))}</strong>` : ''}</div>` : ''}
    </form>
  `;

  const footerHtml = `
    <button type="button" class="btn btn-secondary" data-modal-close>${escapeHtml(t('cancel'))}</button>
    <button type="submit" form="material-form" class="btn btn-primary" id="save-mat-btn">
      ${icon('check', 16)} ${escapeHtml(t('save'))}
    </button>
  `;

  openModal({
    title: existing ? `${t('edit')} — ${existing.name}` : t('addMaterial'),
    bodyHtml,
    footerHtml,
    size: 'lg',
    onMount: (modalEl, close) => {
      const qtyInput = modalEl.querySelector('#mat-qty');
      const priceInput = modalEl.querySelector('#mat-unit-price');
      const liveTotalEl = modalEl.querySelector('#mat-live-total');
      const statusSel = modalEl.querySelector('#mat-pay-status');
      const partialWrap = modalEl.querySelector('#mat-partial-wrap');
      const supSel = modalEl.querySelector('#mat-sup-sel');
      const supNameIn = modalEl.querySelector('#mat-sup-name');

      supSel?.addEventListener('change', () => {
        const s = suppliers.find((x) => x.id === supSel.value);
        if (s && !supNameIn.value.trim()) supNameIn.value = s.name;
        else if (s) supNameIn.value = s.name;
      });

      const updateLiveTotal = () => {
        const total = roundMoney(Number(qtyInput.value || 0) * Number(priceInput.value || 0));
        liveTotalEl.textContent = formatPKR(total);
      };
      qtyInput.addEventListener('input', updateLiveTotal);
      priceInput.addEventListener('input', updateLiveTotal);

      statusSel.addEventListener('change', () => {
        partialWrap.style.display = statusSel.value === 'partial' ? 'flex' : 'none';
      });

      const uploader = mountAttachmentUploader(modalEl.querySelector('#mat-receipt-uploader'), {
        existingAttachment: existingAtt,
        label: t('attachReceipt'),
        type: 'receipt',
      });

      const form = modalEl.querySelector('#material-form');
      const saveBtn = modalEl.querySelector('#save-mat-btn');
      const readCustomFields = bindCustomFieldsEditor(form);

      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(form);
        const payload = {
          id: existing?.id,
          projectId: fd.get('projectId'),
          name: fd.get('name'),
          category: fd.get('category'),
          quantity: Number(fd.get('quantity')),
          unit: fd.get('unit'),
          unitPrice: Number(fd.get('unitPrice')),
          purchaseDate: fd.get('purchaseDate'),
          supplierId: fd.get('supplierId') || null,
          supplier: fd.get('supplier'),
          billNumber: fd.get('billNumber'),
          paymentStatus: fd.get('paymentStatus'),
          paymentMethod: fd.get('paymentMethod'),
          paidAmount: Number(fd.get('paidAmount') || 0),
          description: fd.get('description'),
          notes: fd.get('notes'),
          customFields: readCustomFields(),
        };

        const check = validateMaterial(payload);
        if (!check.valid) {
          showToast({ type: 'error', title: 'Validation Error', message: check.errors[0] });
          return;
        }

        const dupes = findPotentialDuplicates('material', payload, state);
        if (dupes.length > 0) {
          const proceed = await confirmDialog({
            title: t('duplicateDetected'),
            message: `A matching material/bill already exists (${dupes[0].label}). Save anyway?`,
            confirmLabel: 'Save Anyway',
            cancelLabel: t('cancel'),
          });
          if (!proceed) return;
        }

        saveBtn.disabled = true;
        try {
          const saved = await MaterialsRepo.save(payload);
          const attId = await uploader.persistAttachment({
            projectId: saved.projectId,
            linkedEntityType: 'material',
            linkedEntityId: saved.id,
            caption: `Receipt: ${saved.name}`,
          });
          if (attId !== saved.attachmentId) {
            await MaterialsRepo.save({ ...saved, attachmentId: attId });
          }
          close();
          showToast({ type: 'success', title: 'Material saved', message: `${saved.name} · ${formatPKR(saved.totalPrice)}` });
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

let matFilter = { query: '', projectId: 'all', category: 'all', paymentStatus: 'all', sort: 'newest' };

export function renderMaterialsPage(container, ctx) {
  const { state, t, refreshData } = ctx;
  const projectMap = new Map(state.projects.map((p) => [p.id, p]));
  const attachmentMap = new Map(state.attachments.map((a) => [a.id, a]));

  const renderTable = () => {
    const q = matFilter.query.trim().toLowerCase();
    const list = state.materials.filter((m) => {
      if (matFilter.projectId !== 'all' && m.projectId !== matFilter.projectId) return false;
      if (matFilter.category !== 'all' && m.category !== matFilter.category) return false;
      if (matFilter.paymentStatus !== 'all' && m.paymentStatus !== matFilter.paymentStatus) return false;
      if (!q) return true;
      return `${m.refNo || ''} ${m.billNumber || ''} ${m.name} ${m.supplier} ${m.description} ${m.category}`.toLowerCase().includes(q);
    });

    list.sort((a, b) => {
      if (matFilter.sort === 'oldest') return (a.purchaseDate || '').localeCompare(b.purchaseDate || '');
      if (matFilter.sort === 'amount_desc') return b.totalPrice - a.totalPrice;
      if (matFilter.sort === 'amount_asc') return a.totalPrice - b.totalPrice;
      return (b.purchaseDate || '').localeCompare(a.purchaseDate || '') || (b.createdAt || '').localeCompare(a.createdAt || '');
    });

    const totalSum = list.reduce((s, m) => roundMoney(s + roundMoney(m.totalPrice)), 0);
    const paidSum = list.reduce((s, m) => {
      if (m.paymentStatus === 'paid') return roundMoney(s + roundMoney(m.totalPrice));
      if (m.paymentStatus === 'partial') return roundMoney(s + roundMoney(m.paidAmount));
      return s;
    }, 0);
    const pendingSum = roundMoney(totalSum - paidSum);

    container.querySelector('#mat-kpi-row').innerHTML = `
      <div class="kpi-card">
        <div class="kpi-label">${escapeHtml(t('materialExpenses'))}</div>
        <div class="kpi-value num">${escapeHtml(formatPKR(totalSum))}</div>
        <div class="kpi-meta">${list.length} records</div>
      </div>
      <div class="kpi-card tone-success">
        <div class="kpi-label">${escapeHtml(t('paid'))}</div>
        <div class="kpi-value num">${escapeHtml(formatPKR(paidSum))}</div>
      </div>
      <div class="kpi-card tone-warning">
        <div class="kpi-label">${escapeHtml(t('unpaid'))}</div>
        <div class="kpi-value num">${escapeHtml(formatPKR(pendingSum))}</div>
      </div>
    `;

    const area = container.querySelector('#mat-table-area');
    if (!list.length) {
      area.innerHTML = `
        <div class="empty-state">
          <div class="empty-state-icon">${icon('materials', 26)}</div>
          <h3 class="empty-state-title">${escapeHtml(t('noRecords'))}</h3>
          <p class="empty-state-desc">${escapeHtml(t('materialManagementDesc'))}</p>
          <button type="button" class="btn btn-primary" id="mat-empty-add">${icon('plus', 16)} ${escapeHtml(t('addMaterial'))}</button>
        </div>
      `;
      area.querySelector('#mat-empty-add')?.addEventListener('click', () => openMaterialModal({ state, t, onSaved: refreshData }));
      return;
    }

    area.innerHTML = `
      <div class="table-container">
        <table class="data-table">
          <thead>
            <tr>
              <th>${escapeHtml(t('date'))}</th>
              <th>${escapeHtml(t('materialName'))}</th>
              <th>${escapeHtml(t('project'))}</th>
              <th>${escapeHtml(t('quantity'))}</th>
              <th class="num">${escapeHtml(t('unitPrice'))}</th>
              <th class="num">${escapeHtml(t('totalPrice'))}</th>
              <th>${escapeHtml(t('status'))}</th>
              <th>${escapeHtml(t('receipt'))}</th>
              <th>${escapeHtml(t('actions'))}</th>
            </tr>
          </thead>
          <tbody>
            ${list.map((m) => {
              const proj = projectMap.get(m.projectId);
              const att = m.attachmentId ? attachmentMap.get(m.attachmentId) : null;
              const statusBadge =
                m.paymentStatus === 'paid'
                  ? `<span class="badge badge-success">${escapeHtml(t('paid'))}</span>`
                  : m.paymentStatus === 'partial'
                  ? `<span class="badge badge-warning">${escapeHtml(t('partial'))}</span>`
                  : `<span class="badge badge-danger">${escapeHtml(t('unpaid'))}</span>`;
              return `
                <tr>
                  <td>${escapeHtml(formatDate(m.purchaseDate, ctx.lang))}</td>
                  <td>
                    <div class="fw-600">${escapeHtml(m.name)} ${m.refNo ? `<span class="badge badge-neutral fs-xs">${escapeHtml(m.refNo)}</span>` : ''}</div>
                    <div class="fs-xs text-muted">${escapeHtml(resolveConfigLabel(state, 'materialCategories', m.category, t))}${m.supplier ? ` · ${escapeHtml(m.supplier)}` : ''}${m.billNumber ? ` · #${escapeHtml(m.billNumber)}` : ''}</div>
                  </td>
                  <td>${escapeHtml(proj ? `${proj.houseNumber}` : '—')}</td>
                  <td class="num">${escapeHtml(formatNumber(m.quantity))} ${escapeHtml(m.unit)}</td>
                  <td class="num">${escapeHtml(formatPKR(m.unitPrice))}</td>
                  <td class="num fw-700">${escapeHtml(formatPKR(m.totalPrice))}</td>
                  <td>${statusBadge}</td>
                  <td>
                    ${
                      att
                        ? `<button type="button" class="receipt-thumb-btn" data-view-att="${escapeHtml(att.id)}" title="View receipt"><img src="${att.thumbnailUrl || att.dataUrl}" alt="Receipt" /></button>`
                        : '<span class="text-muted fs-xs">—</span>'
                    }
                  </td>
                  <td>
                    <div class="table-actions">
                      <button type="button" class="btn btn-secondary btn-icon btn-sm" data-print-mat="${escapeHtml(m.id)}" title="${escapeHtml(t('printVoucher'))}">${icon('printer', 14)}</button>
                      <button type="button" class="btn btn-secondary btn-icon btn-sm" data-edit-mat="${escapeHtml(m.id)}" title="${escapeHtml(t('edit'))}">${icon('edit', 14)}</button>
                      <button type="button" class="btn btn-danger-soft btn-icon btn-sm" data-del-mat="${escapeHtml(m.id)}" title="${escapeHtml(t('delete'))}">${icon('trash', 14)}</button>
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

    area.querySelectorAll('[data-print-mat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const rec = state.materials.find((x) => x.id === btn.dataset.printMat);
        if (rec) printMaterialVoucher(rec, projectMap.get(rec.projectId), t);
      });
    });

    area.querySelectorAll('[data-edit-mat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const rec = state.materials.find((x) => x.id === btn.dataset.editMat);
        if (rec) openMaterialModal({ existing: rec, state, t, onSaved: refreshData });
      });
    });

    area.querySelectorAll('[data-del-mat]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const rec = state.materials.find((x) => x.id === btn.dataset.delMat);
        if (!rec) return;
        const ok = await confirmDialog({
          title: t('confirmDelete'),
          message: `Move material "${rec.name}" (${formatPKR(rec.totalPrice)}) to Recently Deleted?`,
          confirmLabel: t('delete'),
          cancelLabel: t('cancel'),
        });
        if (!ok) return;
        const trashEntry = await TrashRepo.moveMaterialToTrash(rec.id);
        await refreshData();
        showToast({
          type: 'info',
          title: 'Material moved to Recently Deleted',
          message: rec.name,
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
          <h1 class="page-header-title">${escapeHtml(t('materialManagement'))}</h1>
          <p class="page-header-desc">${escapeHtml(t('materialManagementDesc'))}</p>
        </div>
        <div class="page-header-actions">
          <button type="button" class="btn btn-primary" id="add-mat-btn">${icon('plus', 17)} ${escapeHtml(t('addMaterial'))}</button>
        </div>
      </div>

      <div class="kpi-grid" id="mat-kpi-row"></div>

      <div class="toolbar">
        <div class="toolbar-group">
          <div class="search-box">
            ${icon('search', 16)}
            <input type="search" class="form-control" id="mat-search" placeholder="${escapeHtml(t('search'))}" value="${escapeHtml(matFilter.query)}" />
          </div>
          <select class="form-control filter-select" id="mat-proj-filter">
            <option value="all">${escapeHtml(t('allProjects'))}</option>
            ${state.projects.map((p) => `<option value="${escapeHtml(p.id)}" ${matFilter.projectId === p.id ? 'selected' : ''}>${escapeHtml(p.houseNumber)} · ${escapeHtml(p.name)}</option>`).join('')}
          </select>
          <select class="form-control filter-select" id="mat-cat-filter">
            <option value="all">${escapeHtml(t('allCategories'))}</option>
            ${getCustomConfig(state).materialCategories.map((c) => `<option value="${escapeHtml(c.id)}" ${matFilter.category === c.id ? 'selected' : ''}>${escapeHtml(resolveConfigLabel(state, 'materialCategories', c.id, t))}</option>`).join('')}
          </select>
          <select class="form-control filter-select" id="mat-status-filter">
            <option value="all">${escapeHtml(t('allStatuses'))}</option>
            <option value="paid" ${matFilter.paymentStatus === 'paid' ? 'selected' : ''}>${escapeHtml(t('paid'))}</option>
            <option value="partial" ${matFilter.paymentStatus === 'partial' ? 'selected' : ''}>${escapeHtml(t('partial'))}</option>
            <option value="unpaid" ${matFilter.paymentStatus === 'unpaid' ? 'selected' : ''}>${escapeHtml(t('unpaid'))}</option>
          </select>
          <select class="form-control filter-select" id="mat-sort">
            <option value="newest" ${matFilter.sort === 'newest' ? 'selected' : ''}>${escapeHtml(t('newestFirst'))}</option>
            <option value="oldest" ${matFilter.sort === 'oldest' ? 'selected' : ''}>${escapeHtml(t('oldestFirst'))}</option>
            <option value="amount_desc" ${matFilter.sort === 'amount_desc' ? 'selected' : ''}>${escapeHtml(t('highestAmount'))}</option>
            <option value="amount_asc" ${matFilter.sort === 'amount_asc' ? 'selected' : ''}>${escapeHtml(t('lowestAmount'))}</option>
          </select>
        </div>
      </div>

      <div id="mat-table-area"></div>
    </div>
  `;

  container.querySelector('#add-mat-btn').addEventListener('click', () => openMaterialModal({ state, t, onSaved: refreshData }));
  container.querySelector('#mat-search').addEventListener('input', (e) => { matFilter.query = e.target.value; renderTable(); });
  container.querySelector('#mat-proj-filter').addEventListener('change', (e) => { matFilter.projectId = e.target.value; renderTable(); });
  container.querySelector('#mat-cat-filter').addEventListener('change', (e) => { matFilter.category = e.target.value; renderTable(); });
  container.querySelector('#mat-status-filter').addEventListener('change', (e) => { matFilter.paymentStatus = e.target.value; renderTable(); });
  container.querySelector('#mat-sort').addEventListener('change', (e) => { matFilter.sort = e.target.value; renderTable(); });

  renderTable();
}
