/* ==========================================================================
   CONSTRUCT PRO — Stage 7: Labour, Attendance & Worker Payments
   Strict single-source-of-truth balance calculations, zero double counting.
   ========================================================================== */

import { icon } from '../components/icons.js';
import { openModal, confirmDialog } from '../components/modal.js';
import { showToast } from '../components/toast.js';
import { mountAttachmentUploader, openLightbox } from '../components/file-preview.js';
import { LabourRepo, PaymentsRepo, TrashRepo } from '../database/repositories.js';
import { computeWorkerFinance } from '../utils/finance.js';
import { validateWorker, validatePayment, findPotentialDuplicates } from '../utils/validators.js';
import { escapeHtml, formatDate, formatDateTime, formatPKR, generateId, roundMoney, todayISO } from '../utils/formatters.js';
import { getCustomConfig, resolveConfigLabel, renderCustomFieldsSection, bindCustomFieldsEditor } from '../utils/config-helper.js';
import { printPaymentVoucher } from '../reports/print-view.js';

export function openWorkerModal({ existing = null, defaultProjectId = '', state, t, onSaved } = {}) {
  const projects = (state.projects || []).filter((p) => p.status !== 'archived' || p.id === existing?.projectId);
  if (!projects.length) {
    showToast({ type: 'warning', title: 'No Project Found', message: 'Please create a construction project first.' });
    return;
  }
  const selectedProjId = existing?.projectId || defaultProjectId || projects[0].id;
  const wageType = existing?.wageType || 'daily';

  const bodyHtml = `
    <form id="worker-form" class="form-grid" novalidate>
      <div class="form-group form-span-2">
        <label class="form-label">${escapeHtml(t('project'))} <span class="req">*</span></label>
        <select name="projectId" class="form-control" required>
          ${projects.map((p) => `<option value="${escapeHtml(p.id)}" ${p.id === selectedProjId ? 'selected' : ''}>${escapeHtml(p.houseNumber)} — ${escapeHtml(p.name)}</option>`).join('')}
        </select>
      </div>

      <div class="form-group">
        <label class="form-label">${escapeHtml(t('workerName'))} <span class="req">*</span></label>
        <input type="text" name="name" class="form-control" placeholder="e.g. Ustad Muhammad Aslam" value="${escapeHtml(existing?.name || '')}" required />
      </div>

      <div class="form-group">
        <label class="form-label">${escapeHtml(t('designation'))} <span class="req">*</span></label>
        <input type="text" name="designation" class="form-control" placeholder="Mason, Labourer, Electrician, Plumber..." value="${escapeHtml(existing?.designation || '')}" required />
      </div>

      <div class="form-group">
        <label class="form-label">${escapeHtml(t('contactInfo'))}</label>
        <input type="tel" name="phone" class="form-control" placeholder="0300-1234567" value="${escapeHtml(existing?.phone || '')}" />
      </div>

      <div class="form-group">
        <label class="form-label">${escapeHtml(t('wageType'))}</label>
        <select name="wageType" id="wrk-wage-type" class="form-control">
          <option value="daily" ${wageType === 'daily' ? 'selected' : ''}>${escapeHtml(t('wageDaily'))}</option>
          <option value="monthly" ${wageType === 'monthly' ? 'selected' : ''}>${escapeHtml(t('wageMonthly'))}</option>
          <option value="contract" ${wageType === 'contract' ? 'selected' : ''}>${escapeHtml(t('wageContract'))}</option>
        </select>
      </div>

      <div class="form-group" id="wrk-daily-wrap" style="display:${wageType === 'daily' ? 'flex' : 'none'};">
        <label class="form-label">${escapeHtml(t('dailyWage'))}</label>
        <input type="number" name="dailyWage" id="wrk-daily-input" class="form-control" min="0" step="50" value="${escapeHtml(existing?.dailyWage ?? 2000)}" />
      </div>

      <div class="form-group" id="wrk-monthly-wrap" style="display:${wageType === 'monthly' ? 'flex' : 'none'};">
        <label class="form-label">${escapeHtml(t('monthlyWage'))}</label>
        <input type="number" name="monthlyWage" id="wrk-monthly-input" class="form-control" min="0" step="500" value="${escapeHtml(existing?.monthlyWage ?? 45000)}" />
      </div>

      <div class="form-group" id="wrk-contract-wrap" style="display:${wageType === 'contract' ? 'flex' : 'none'};">
        <label class="form-label">${escapeHtml(t('contractAmount'))}</label>
        <input type="number" name="contractAmount" id="wrk-contract-input" class="form-control" min="0" step="500" value="${escapeHtml(existing?.contractAmount ?? 0)}" />
      </div>

      <div class="form-group" id="wrk-days-wrap" style="display:${wageType !== 'contract' ? 'flex' : 'none'};">
        <label class="form-label">${escapeHtml(t('workingDays'))}</label>
        <input type="number" name="workingDays" id="wrk-days-input" class="form-control" min="0" step="0.5" value="${escapeHtml(existing?.workingDays ?? 0)}" />
      </div>

      <div class="form-span-2 calculated-banner">
        <span class="fw-600 fs-sm">${escapeHtml(t('totalEarned'))}</span>
        <strong class="fs-lg num" id="wrk-live-earned">Rs. 0</strong>
      </div>

      <div class="form-group form-span-2">
        <label class="form-label">${escapeHtml(t('notes'))}</label>
        <textarea name="notes" class="form-control" rows="2">${escapeHtml(existing?.notes || '')}</textarea>
      </div>
      ${renderCustomFieldsSection(existing?.customFields || [], t)}
      ${existing?.refNo || existing?.updatedAt ? `<div class="form-span-2 fs-xs text-muted">${existing?.refNo ? `<strong>${escapeHtml(t('refNo'))}:</strong> ${escapeHtml(existing.refNo)} · ` : ''}${existing?.updatedAt ? `${escapeHtml(t('lastModified'))}: <strong>${escapeHtml(formatDateTime(existing.updatedAt))}</strong>` : ''}</div>` : ''}
    </form>
  `;

  const footerHtml = `
    <button type="button" class="btn btn-secondary" data-modal-close>${escapeHtml(t('cancel'))}</button>
    <button type="submit" form="worker-form" class="btn btn-primary" id="save-worker-btn">${icon('check', 16)} ${escapeHtml(t('save'))}</button>
  `;

  openModal({
    title: existing ? `${t('editWorker')} — ${existing.name}` : t('addWorker'),
    bodyHtml,
    footerHtml,
    onMount: (modalEl, close) => {
      const typeSel = modalEl.querySelector('#wrk-wage-type');
      const dailyWrap = modalEl.querySelector('#wrk-daily-wrap');
      const monthlyWrap = modalEl.querySelector('#wrk-monthly-wrap');
      const contractWrap = modalEl.querySelector('#wrk-contract-wrap');
      const daysWrap = modalEl.querySelector('#wrk-days-wrap');

      const dailyIn = modalEl.querySelector('#wrk-daily-input');
      const monthlyIn = modalEl.querySelector('#wrk-monthly-input');
      const contractIn = modalEl.querySelector('#wrk-contract-input');
      const daysIn = modalEl.querySelector('#wrk-days-input');
      const earnedEl = modalEl.querySelector('#wrk-live-earned');

      const syncVisibilityAndEarned = () => {
        const wt = typeSel.value;
        dailyWrap.style.display = wt === 'daily' ? 'flex' : 'none';
        monthlyWrap.style.display = wt === 'monthly' ? 'flex' : 'none';
        contractWrap.style.display = wt === 'contract' ? 'flex' : 'none';
        daysWrap.style.display = wt !== 'contract' ? 'flex' : 'none';

        let earned = 0;
        const d = Number(daysIn.value || 0);
        if (wt === 'daily') earned = roundMoney(Number(dailyIn.value || 0) * d);
        else if (wt === 'monthly') earned = roundMoney((Number(monthlyIn.value || 0) / 30) * d);
        else earned = roundMoney(Number(contractIn.value || 0));
        earnedEl.textContent = formatPKR(earned);
      };

      typeSel.addEventListener('change', syncVisibilityAndEarned);
      [dailyIn, monthlyIn, contractIn, daysIn].forEach((inp) => inp.addEventListener('input', syncVisibilityAndEarned));
      syncVisibilityAndEarned();

      const form = modalEl.querySelector('#worker-form');
      const saveBtn = modalEl.querySelector('#save-worker-btn');
      const readCustomFields = bindCustomFieldsEditor(form);

      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(form);
        const payload = {
          id: existing?.id,
          projectId: fd.get('projectId'),
          name: fd.get('name'),
          designation: fd.get('designation'),
          phone: fd.get('phone'),
          wageType: fd.get('wageType'),
          dailyWage: Number(fd.get('dailyWage') || 0),
          monthlyWage: Number(fd.get('monthlyWage') || 0),
          contractAmount: Number(fd.get('contractAmount') || 0),
          workingDays: Number(fd.get('workingDays') || 0),
          notes: fd.get('notes'),
          customFields: readCustomFields(),
        };
        const check = validateWorker(payload);
        if (!check.valid) {
          showToast({ type: 'error', title: 'Validation Error', message: check.errors[0] });
          return;
        }
        saveBtn.disabled = true;
        try {
          const saved = await LabourRepo.save(payload);
          close();
          showToast({ type: 'success', title: 'Worker saved', message: saved.name });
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

export function openPaymentModal({ existing = null, defaultWorkerId = '', defaultProjectId = '', state, t, onSaved } = {}) {
  const workers = state.labour || [];
  if (!workers.length) {
    showToast({ type: 'info', title: 'Add Worker First', message: 'Create a worker profile before recording a payment.' });
    openWorkerModal({ defaultProjectId, state, t, onSaved });
    return;
  }

  const cfg = getCustomConfig(state);
  const chosenWorker = workers.find((w) => w.id === (existing?.workerId || defaultWorkerId))
    || (defaultProjectId ? workers.find((w) => w.projectId === defaultProjectId) : null)
    || workers[0];

  const existingAtt = existing?.attachmentId
    ? (state.attachments || []).find((a) => a.id === existing.attachmentId) || null
    : null;

  const ikey = existing?.idempotencyKey || generateId('payreq');

  const bodyHtml = `
    <form id="payment-form" class="form-grid" novalidate>
      <div class="form-group form-span-2">
        <label class="form-label">${escapeHtml(t('selectWorker'))} <span class="req">*</span></label>
        <select name="workerId" id="pay-worker-sel" class="form-control" required>
          ${workers.map((w) => {
            const proj = state.projects.find((p) => p.id === w.projectId);
            return `<option value="${escapeHtml(w.id)}" data-project-id="${escapeHtml(w.projectId)}" ${w.id === chosenWorker.id ? 'selected' : ''}>${escapeHtml(w.name)} (${escapeHtml(w.designation)}) — ${escapeHtml(proj?.houseNumber || '')}</option>`;
          }).join('')}
        </select>
      </div>

      <div class="form-span-2 calculated-banner" id="pay-worker-balance-banner"></div>

      <div class="form-group">
        <label class="form-label">${escapeHtml(t('paymentType'))}</label>
        <select name="paymentType" class="form-control">
          <option value="wage" ${!existing || existing?.paymentType === 'wage' ? 'selected' : ''}>${escapeHtml(t('payTypeWage'))}</option>
          <option value="partial" ${existing?.paymentType === 'partial' ? 'selected' : ''}>${escapeHtml(t('partial'))}</option>
          <option value="advance" ${existing?.paymentType === 'advance' ? 'selected' : ''}>${escapeHtml(t('payTypeAdvance'))}</option>
          <option value="settlement" ${existing?.paymentType === 'settlement' ? 'selected' : ''}>${escapeHtml(t('payTypeSettlement'))}</option>
          <option value="bonus" ${existing?.paymentType === 'bonus' ? 'selected' : ''}>${escapeHtml(t('payTypeBonus'))}</option>
        </select>
      </div>

      <div class="form-group">
        <label class="form-label">${escapeHtml(t('amount'))} (PKR) <span class="req">*</span></label>
        <input type="number" name="amount" class="form-control" min="1" step="any" placeholder="10000" value="${escapeHtml(existing?.amount ?? '')}" required />
      </div>

      <div class="form-group">
        <label class="form-label">${escapeHtml(t('paymentDate'))} <span class="req">*</span></label>
        <input type="date" name="paymentDate" class="form-control" value="${escapeHtml(existing?.paymentDate || todayISO())}" required />
      </div>

      <div class="form-group">
        <label class="form-label">${escapeHtml(t('paymentMethod'))}</label>
        <select name="paymentMethod" class="form-control">
          ${cfg.paymentMethods.map((m) => `<option value="${escapeHtml(m.id)}" ${(existing?.paymentMethod || 'cash') === m.id ? 'selected' : ''}>${escapeHtml(resolveConfigLabel(state, 'paymentMethods', m.id, t))}</option>`).join('')}
        </select>
      </div>

      <div class="form-group form-span-2">
        <label class="form-label">${escapeHtml(t('description'))}</label>
        <input type="text" name="description" class="form-control" placeholder="e.g. Weekly wages / Advance for masonry" value="${escapeHtml(existing?.description || '')}" />
      </div>

      ${renderCustomFieldsSection(existing?.customFields || [], t)}
      <div class="form-span-2" id="pay-receipt-uploader"></div>
      ${existing?.refNo || existing?.updatedAt ? `<div class="form-span-2 fs-xs text-muted">${existing?.refNo ? `<strong>${escapeHtml(t('refNo'))}:</strong> ${escapeHtml(existing.refNo)} · ` : ''}${existing?.updatedAt ? `${escapeHtml(t('lastModified'))}: <strong>${escapeHtml(formatDateTime(existing.updatedAt))}</strong>` : ''}</div>` : ''}
    </form>
  `;

  const footerHtml = `
    <button type="button" class="btn btn-secondary" data-modal-close>${escapeHtml(t('cancel'))}</button>
    <button type="submit" form="payment-form" class="btn btn-primary" id="save-pay-btn">${icon('check', 16)} ${escapeHtml(t('save'))}</button>
  `;

  openModal({
    title: existing ? `${t('edit')} — ${t('recordPayment')}` : t('recordPayment'),
    bodyHtml,
    footerHtml,
    onMount: (modalEl, close) => {
      const workerSel = modalEl.querySelector('#pay-worker-sel');
      const bannerEl = modalEl.querySelector('#pay-worker-balance-banner');

      const updateBalanceBanner = () => {
        const wrk = workers.find((w) => w.id === workerSel.value);
        if (!wrk) return;
        const wf = computeWorkerFinance(wrk, state.payments);
        bannerEl.innerHTML = `
          <div>
            <div class="fs-xs text-muted">${escapeHtml(t('totalEarned'))}: <strong class="num">${escapeHtml(formatPKR(wf.totalEarned))}</strong> · ${escapeHtml(t('amountPaid'))}: <strong class="num">${escapeHtml(formatPKR(wf.totalPaid))}</strong></div>
          </div>
          <div class="fw-700 num ${wf.outstandingBalance > 0 ? 'text-warning' : 'text-success'}">
            ${escapeHtml(wf.outstandingBalance >= 0 ? t('remainingBalance') : t('advanceCredit'))}: ${escapeHtml(formatPKR(Math.abs(wf.outstandingBalance)))}
          </div>
        `;
      };
      workerSel.addEventListener('change', updateBalanceBanner);
      updateBalanceBanner();

      const uploader = mountAttachmentUploader(modalEl.querySelector('#pay-receipt-uploader'), {
        existingAttachment: existingAtt,
        label: t('attachReceipt'),
        type: 'receipt',
      });

      const form = modalEl.querySelector('#payment-form');
      const saveBtn = modalEl.querySelector('#save-pay-btn');
      const readCustomFields = bindCustomFieldsEditor(form);

      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (saveBtn.disabled) return;
        const fd = new FormData(form);
        const selOption = workerSel.options[workerSel.selectedIndex];
        const projectId = selOption?.dataset.projectId || chosenWorker.projectId;
        const payload = {
          id: existing?.id,
          projectId,
          workerId: fd.get('workerId'),
          paymentType: fd.get('paymentType'),
          amount: Number(fd.get('amount')),
          paymentDate: fd.get('paymentDate'),
          paymentMethod: fd.get('paymentMethod'),
          description: fd.get('description'),
          idempotencyKey: ikey,
          customFields: readCustomFields(),
        };

        const check = validatePayment(payload);
        if (!check.valid) {
          showToast({ type: 'error', title: 'Validation Error', message: check.errors[0] });
          return;
        }

        const dupes = findPotentialDuplicates('payment', payload, state);
        if (dupes.length > 0) {
          const proceed = await confirmDialog({
            title: t('duplicateDetected'),
            message: `A matching worker payment already exists (${dupes[0].label}). Record anyway?`,
            confirmLabel: 'Save Anyway',
            cancelLabel: t('cancel'),
          });
          if (!proceed) return;
        }

        saveBtn.disabled = true;
        try {
          const saved = await PaymentsRepo.save(payload);
          const attId = await uploader.persistAttachment({
            projectId: saved.projectId,
            linkedEntityType: 'payment',
            linkedEntityId: saved.id,
            caption: `Worker payment receipt`,
          });
          if (attId !== saved.attachmentId) {
            await PaymentsRepo.save({ ...saved, attachmentId: attId });
          }
          close();
          showToast({ type: 'success', title: 'Payment recorded', message: formatPKR(saved.amount) });
          await onSaved?.(saved);
        } catch (err) {
          showToast({ type: 'error', title: 'Payment Failed', message: err.message });
          saveBtn.disabled = false;
        }
      });
    },
  });
}

export function openAttendanceModal({ worker, t, onSaved }) {
  const recentLog = (worker.attendanceLog || []).slice(0, 12);
  const bodyHtml = `
    <div style="display:flex;flex-direction:column;gap:16px;">
      <div class="calculated-banner">
        <div>
          <div class="fw-700">${escapeHtml(worker.name)}</div>
          <div class="fs-xs text-muted">${escapeHtml(worker.designation)}</div>
        </div>
        <div class="fw-700 num">${worker.workingDays || 0} ${escapeHtml(t('workingDays'))}</div>
      </div>

      <form id="att-mark-form" class="form-grid">
        <div class="form-group">
          <label class="form-label">${escapeHtml(t('date'))}</label>
          <input type="date" name="date" class="form-control" value="${todayISO()}" required />
        </div>
        <div class="form-group">
          <label class="form-label">${escapeHtml(t('attendance'))}</label>
          <select name="status" class="form-control">
            <option value="present">${escapeHtml(t('presentDay'))}</option>
            <option value="half">${escapeHtml(t('halfDay'))}</option>
            <option value="absent">${escapeHtml(t('absentDay'))}</option>
          </select>
        </div>
        <div class="form-group form-span-2">
          <label class="form-label">${escapeHtml(t('notes'))}</label>
          <input type="text" name="note" class="form-control" placeholder="Optional shift note" />
        </div>
        <div class="form-span-2">
          <button type="submit" class="btn btn-primary" style="width:100%;">${icon('check', 16)} ${escapeHtml(t('markAttendance'))}</button>
        </div>
      </form>

      ${
        recentLog.length
          ? `
        <div>
          <div class="fw-700 fs-sm" style="margin-bottom:8px;">Recent Attendance Log</div>
          <div class="table-container">
            <table class="data-table">
              <thead><tr><th>${escapeHtml(t('date'))}</th><th>${escapeHtml(t('status'))}</th><th>${escapeHtml(t('notes'))}</th></tr></thead>
              <tbody>
                ${recentLog.map((item) => `
                  <tr>
                    <td>${escapeHtml(formatDate(item.date))}</td>
                    <td><span class="badge ${item.status === 'present' ? 'badge-success' : item.status === 'half' ? 'badge-warning' : 'badge-neutral'}">${escapeHtml(item.status)}</span></td>
                    <td>${escapeHtml(item.note || '—')}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>
      `
          : ''
      }
    </div>
  `;

  openModal({
    title: `${t('attendance')} — ${worker.name}`,
    bodyHtml,
    onMount: (modalEl, close) => {
      modalEl.querySelector('#att-mark-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        await LabourRepo.markAttendance(worker.id, fd.get('date'), fd.get('status'), fd.get('note'));
        close();
        showToast({ type: 'success', title: 'Attendance updated' });
        await onSaved?.();
      });
    },
  });
}

let labourTab = 'workers';
let labourFilter = { query: '', projectId: 'all' };

export function renderLabourPage(container, ctx) {
  const { state, t, refreshData } = ctx;
  const projectMap = new Map(state.projects.map((p) => [p.id, p]));
  const workerMap = new Map(state.labour.map((w) => [w.id, w]));
  const attachmentMap = new Map(state.attachments.map((a) => [a.id, a]));

  const renderContent = () => {
    const q = labourFilter.query.trim().toLowerCase();
    const filteredWorkers = state.labour.filter((w) => {
      if (labourFilter.projectId !== 'all' && w.projectId !== labourFilter.projectId) return false;
      if (!q) return true;
      return `${w.refNo || ''} ${w.name} ${w.designation} ${w.phone}`.toLowerCase().includes(q);
    });

    const filteredPayments = state.payments.filter((p) => {
      if (labourFilter.projectId !== 'all' && p.projectId !== labourFilter.projectId) return false;
      if (!q) return true;
      const w = workerMap.get(p.workerId);
      return `${p.refNo || ''} ${w?.name || ''} ${w?.designation || ''} ${p.description} ${p.paymentType}`.toLowerCase().includes(q);
    });

    const summaries = filteredWorkers.map((w) => computeWorkerFinance(w, state.payments));
    const totalCost = summaries.reduce((s, ws) => roundMoney(s + ws.totalLabourCost), 0);
    const totalPaid = summaries.reduce((s, ws) => roundMoney(s + ws.totalPaid), 0);
    const totalBalance = summaries.reduce((s, ws) => roundMoney(s + Math.max(0, ws.outstandingBalance)), 0);

    container.querySelector('#labour-kpi-row').innerHTML = `
      <div class="kpi-card tone-teal">
        <div class="kpi-label">${escapeHtml(t('totalLabourCost'))}</div>
        <div class="kpi-value num">${escapeHtml(formatPKR(totalCost))}</div>
        <div class="kpi-meta">${filteredWorkers.length} workers</div>
      </div>
      <div class="kpi-card tone-success">
        <div class="kpi-label">${escapeHtml(t('amountPaid'))}</div>
        <div class="kpi-value num">${escapeHtml(formatPKR(totalPaid))}</div>
      </div>
      <div class="kpi-card tone-warning">
        <div class="kpi-label">${escapeHtml(t('remainingBalance'))}</div>
        <div class="kpi-value num">${escapeHtml(formatPKR(totalBalance))}</div>
      </div>
    `;

    const area = container.querySelector('#labour-main-area');

    if (labourTab === 'workers') {
      if (!summaries.length) {
        area.innerHTML = `
          <div class="empty-state">
            <div class="empty-state-icon">${icon('labour', 26)}</div>
            <h3 class="empty-state-title">${escapeHtml(t('noRecords'))}</h3>
            <p class="empty-state-desc">${escapeHtml(t('labourManagementDesc'))}</p>
            <button type="button" class="btn btn-primary" id="empty-add-wrk">${icon('userPlus', 16)} ${escapeHtml(t('addWorker'))}</button>
          </div>
        `;
        area.querySelector('#empty-add-wrk')?.addEventListener('click', () => openWorkerModal({ state, t, onSaved: refreshData }));
        return;
      }

      area.innerHTML = `
        <div class="workers-grid">
          ${summaries.map((ws) => {
            const w = ws.worker;
            const proj = projectMap.get(w.projectId);
            const initials = w.name.split(/\s+/).slice(0, 2).map((s) => s[0] || '').join('').toUpperCase() || 'W';
            const wageLabel = w.wageType === 'monthly'
              ? `${formatPKR(w.monthlyWage)} / mo`
              : w.wageType === 'contract'
              ? `${formatPKR(w.contractAmount)} fixed`
              : `${formatPKR(w.dailyWage)} / day`;
            const bal = ws.outstandingBalance;

            return `
              <div class="worker-card">
                <div class="worker-header">
                  <div style="display:flex;gap:12px;align-items:center;min-width:0;">
                    <div class="worker-avatar">${escapeHtml(initials)}</div>
                    <div style="min-width:0;">
                      <div class="fw-700" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(w.name)}</div>
                      <div class="fs-xs text-muted">${escapeHtml(w.designation)} · ${escapeHtml(proj?.houseNumber || '—')}</div>
                    </div>
                  </div>
                  <span class="badge badge-blue num">${escapeHtml(wageLabel)}</span>
                </div>

                <div class="fs-xs text-secondary" style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:6px;">
                  <span>${escapeHtml(t('workingDays'))}: <strong class="num">${w.workingDays || 0}</strong></span>
                  ${w.phone ? `<span class="ltr-inline">${icon('phone', 12)} ${escapeHtml(w.phone)}</span>` : ''}
                </div>

                <div class="worker-stats-grid">
                  <div class="worker-stat-box">
                    <div class="worker-stat-label">${escapeHtml(t('totalLabourCost'))}</div>
                    <div class="worker-stat-val num">${escapeHtml(formatPKR(ws.totalLabourCost))}</div>
                  </div>
                  <div class="worker-stat-box">
                    <div class="worker-stat-label">${escapeHtml(t('amountPaid'))}</div>
                    <div class="worker-stat-val num text-success">${escapeHtml(formatPKR(ws.totalPaid))}</div>
                  </div>
                  <div class="worker-stat-box">
                    <div class="worker-stat-label">${escapeHtml(bal >= 0 ? t('remainingBalance') : t('advanceCredit'))}</div>
                    <div class="worker-stat-val num ${bal > 0 ? 'text-warning' : 'text-success'}">${escapeHtml(formatPKR(Math.abs(bal)))}</div>
                  </div>
                </div>

                <div style="display:flex;flex-wrap:wrap;gap:6px;padding-top:6px;border-top:1px solid var(--border-color);">
                  <button type="button" class="btn btn-primary btn-sm" data-pay-wrk="${escapeHtml(w.id)}">${icon('wallet', 14)} ${escapeHtml(t('recordPayment'))}</button>
                  <button type="button" class="btn btn-secondary btn-sm" data-att-wrk="${escapeHtml(w.id)}">${icon('calendar', 14)} ${escapeHtml(t('attendance'))}</button>
                  <button type="button" class="btn btn-secondary btn-sm" data-hist-wrk="${escapeHtml(w.id)}">${icon('eye', 14)} ${escapeHtml(t('viewHistory'))}</button>
                  <button type="button" class="btn btn-secondary btn-icon btn-sm" data-edit-wrk="${escapeHtml(w.id)}" title="${escapeHtml(t('edit'))}">${icon('edit', 14)}</button>
                  <button type="button" class="btn btn-danger-soft btn-icon btn-sm" data-del-wrk="${escapeHtml(w.id)}" title="${escapeHtml(t('delete'))}">${icon('trash', 14)}</button>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      `;

      area.querySelectorAll('[data-pay-wrk]').forEach((btn) => {
        btn.addEventListener('click', () => openPaymentModal({ defaultWorkerId: btn.dataset.payWrk, state, t, onSaved: refreshData }));
      });
      area.querySelectorAll('[data-att-wrk]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const wrk = state.labour.find((w) => w.id === btn.dataset.attWrk);
          if (wrk) openAttendanceModal({ worker: wrk, t, onSaved: refreshData });
        });
      });
      area.querySelectorAll('[data-hist-wrk]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const ws = summaries.find((s) => s.worker.id === btn.dataset.histWrk);
          if (!ws) return;
          const wrk = ws.worker;
          const payRows = [...ws.payments].sort((a, b) => (b.paymentDate || '').localeCompare(a.paymentDate || ''));
          const attRows = wrk.attendanceLog || [];
          openModal({
            title: `${t('workerHistory')} — ${wrk.name}`,
            size: 'lg',
            bodyHtml: `
              <div style="display:flex;flex-direction:column;gap:16px;">
                <div class="worker-stats-grid">
                  <div class="worker-stat-box">
                    <div class="worker-stat-label">${escapeHtml(t('totalLabourCost'))}</div>
                    <div class="worker-stat-val num">${escapeHtml(formatPKR(ws.totalLabourCost))}</div>
                  </div>
                  <div class="worker-stat-box">
                    <div class="worker-stat-label">${escapeHtml(t('amountPaid'))}</div>
                    <div class="worker-stat-val num text-success">${escapeHtml(formatPKR(ws.totalPaid))}</div>
                  </div>
                  <div class="worker-stat-box">
                    <div class="worker-stat-label">${escapeHtml(t('remainingBalance'))}</div>
                    <div class="worker-stat-val num">${escapeHtml(formatPKR(ws.outstandingBalance))}</div>
                  </div>
                </div>
                <div>
                  <h4 class="fw-700 fs-sm" style="margin-bottom:8px;">${escapeHtml(t('paymentHistory'))} (${payRows.length})</h4>
                  ${
                    payRows.length
                      ? `<div class="table-container"><table class="data-table"><thead><tr><th>${escapeHtml(t('date'))}</th><th>${escapeHtml(t('paymentType'))}</th><th>${escapeHtml(t('paymentMethod'))}</th><th>${escapeHtml(t('description'))}</th><th class="num">${escapeHtml(t('amount'))}</th><th>${escapeHtml(t('actions'))}</th></tr></thead><tbody>
                        ${payRows.map((p) => `<tr><td>${escapeHtml(formatDate(p.paymentDate, ctx.lang))}</td><td><span class="badge badge-blue">${escapeHtml(p.paymentType)}</span></td><td>${escapeHtml(p.paymentMethod || 'cash')}</td><td>${escapeHtml(p.description || '—')}</td><td class="num fw-700">${escapeHtml(formatPKR(p.amount))}</td><td><button type="button" class="btn btn-secondary btn-icon btn-sm" data-hist-edit-pay="${escapeHtml(p.id)}" title="${escapeHtml(t('edit'))}">${icon('edit', 13)}</button></td></tr>`).join('')}
                        </tbody></table></div>`
                      : `<p class="fs-sm text-muted">${escapeHtml(t('noRecords'))}</p>`
                  }
                </div>
                <div>
                  <h4 class="fw-700 fs-sm" style="margin-bottom:8px;">${escapeHtml(t('attendanceHistory'))} (${attRows.length})</h4>
                  ${
                    attRows.length
                      ? `<div class="table-container"><table class="data-table"><thead><tr><th>${escapeHtml(t('date'))}</th><th>${escapeHtml(t('status'))}</th><th>${escapeHtml(t('notes'))}</th></tr></thead><tbody>
                        ${attRows.map((a) => `<tr><td>${escapeHtml(formatDate(a.date, ctx.lang))}</td><td><span class="badge ${a.status === 'present' ? 'badge-success' : a.status === 'half' ? 'badge-warning' : 'badge-neutral'}">${escapeHtml(a.status)}</span></td><td>${escapeHtml(a.note || '—')}</td></tr>`).join('')}
                        </tbody></table></div>`
                      : `<p class="fs-sm text-muted">${escapeHtml(t('noRecords'))}</p>`
                  }
                </div>
              </div>
            `,
            onMount: (modalEl, close) => {
              modalEl.querySelectorAll('[data-hist-edit-pay]').forEach((editBtn) => {
                editBtn.addEventListener('click', () => {
                  const pay = state.payments.find((x) => x.id === editBtn.dataset.histEditPay);
                  if (pay) {
                    close();
                    openPaymentModal({ existing: pay, state, t, onSaved: refreshData });
                  }
                });
              });
            },
          });
        });
      });
      area.querySelectorAll('[data-edit-wrk]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const wrk = state.labour.find((w) => w.id === btn.dataset.editWrk);
          if (wrk) openWorkerModal({ existing: wrk, state, t, onSaved: refreshData });
        });
      });
      area.querySelectorAll('[data-del-wrk]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const wrk = state.labour.find((w) => w.id === btn.dataset.delWrk);
          if (!wrk) return;
          const ok = await confirmDialog({
            title: t('confirmDelete'),
            message: `Move worker "${wrk.name}" and all their payment history to Recently Deleted?`,
            confirmLabel: t('delete'),
            cancelLabel: t('cancel'),
          });
          if (!ok) return;
          const trashEntry = await TrashRepo.moveWorkerToTrash(wrk.id);
          await refreshData();
          showToast({
            type: 'info',
            title: 'Worker moved to Recently Deleted',
            message: wrk.name,
            actionLabel: trashEntry ? t('undo') : '',
            onAction: trashEntry ? async () => { await TrashRepo.restore(trashEntry.id); await refreshData(); } : null,
          });
        });
      });
    } else {
      if (!filteredPayments.length) {
        area.innerHTML = `
          <div class="empty-state">
            <div class="empty-state-icon">${icon('wallet', 26)}</div>
            <h3 class="empty-state-title">${escapeHtml(t('noRecords'))}</h3>
            <button type="button" class="btn btn-primary" id="empty-add-pay">${icon('plus', 16)} ${escapeHtml(t('recordPayment'))}</button>
          </div>
        `;
        area.querySelector('#empty-add-pay')?.addEventListener('click', () => openPaymentModal({ state, t, onSaved: refreshData }));
        return;
      }

      area.innerHTML = `
        <div class="table-container">
          <table class="data-table">
            <thead>
              <tr>
                <th>${escapeHtml(t('date'))}</th>
                <th>${escapeHtml(t('workerName'))}</th>
                <th>${escapeHtml(t('project'))}</th>
                <th>${escapeHtml(t('paymentType'))}</th>
                <th>${escapeHtml(t('paymentMethod'))}</th>
                <th>${escapeHtml(t('description'))}</th>
                <th class="num">${escapeHtml(t('amount'))}</th>
                <th>${escapeHtml(t('receipt'))}</th>
                <th>${escapeHtml(t('actions'))}</th>
              </tr>
            </thead>
            <tbody>
              ${filteredPayments.map((p) => {
                const wrk = workerMap.get(p.workerId);
                const proj = projectMap.get(p.projectId);
                const att = p.attachmentId ? attachmentMap.get(p.attachmentId) : null;
                return `
                  <tr>
                    <td>${escapeHtml(formatDate(p.paymentDate, ctx.lang))}</td>
                    <td>
                      <div class="fw-600">${escapeHtml(wrk?.name || 'Worker')} ${p.refNo ? `<span class="badge badge-neutral fs-xs">${escapeHtml(p.refNo)}</span>` : ''}</div>
                      <div class="fs-xs text-muted">${escapeHtml(wrk?.designation || '')}</div>
                    </td>
                    <td>${escapeHtml(proj?.houseNumber || '—')}</td>
                    <td><span class="badge ${p.paymentType === 'advance' ? 'badge-warning' : p.paymentType === 'bonus' ? 'badge-teal' : 'badge-blue'}">${escapeHtml(p.paymentType)}</span></td>
                    <td>${escapeHtml(resolveConfigLabel(state, 'paymentMethods', p.paymentMethod || 'cash', t))}</td>
                    <td>${escapeHtml(p.description || '—')}</td>
                    <td class="num fw-700">${escapeHtml(formatPKR(p.amount))}</td>
                    <td>
                      ${att ? `<button type="button" class="receipt-thumb-btn" data-view-att="${escapeHtml(att.id)}"><img src="${att.thumbnailUrl || att.dataUrl}" alt="Receipt" /></button>` : '—'}
                    </td>
                    <td>
                      <div class="table-actions">
                        <button type="button" class="btn btn-secondary btn-icon btn-sm" data-print-pay="${escapeHtml(p.id)}" title="${escapeHtml(t('printVoucher'))}">${icon('printer', 14)}</button>
                        <button type="button" class="btn btn-secondary btn-icon btn-sm" data-edit-pay="${escapeHtml(p.id)}">${icon('edit', 14)}</button>
                        <button type="button" class="btn btn-danger-soft btn-icon btn-sm" data-del-pay="${escapeHtml(p.id)}">${icon('trash', 14)}</button>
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

      area.querySelectorAll('[data-print-pay]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const pay = state.payments.find((p) => p.id === btn.dataset.printPay);
          if (pay) printPaymentVoucher(pay, workerMap.get(pay.workerId), projectMap.get(pay.projectId));
        });
      });

      area.querySelectorAll('[data-edit-pay]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const pay = state.payments.find((p) => p.id === btn.dataset.editPay);
          if (pay) openPaymentModal({ existing: pay, state, t, onSaved: refreshData });
        });
      });

      area.querySelectorAll('[data-del-pay]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const pay = state.payments.find((p) => p.id === btn.dataset.delPay);
          if (!pay) return;
          const ok = await confirmDialog({
            title: t('confirmDelete'),
            message: `Move payment of ${formatPKR(pay.amount)} to Recently Deleted? Worker balance will recalculate automatically.`,
            confirmLabel: t('delete'),
            cancelLabel: t('cancel'),
          });
          if (!ok) return;
          const trashEntry = await TrashRepo.movePaymentToTrash(pay.id);
          await refreshData();
          showToast({
            type: 'info',
            title: 'Payment moved to Recently Deleted',
            message: formatPKR(pay.amount),
            actionLabel: trashEntry ? t('undo') : '',
            onAction: trashEntry ? async () => { await TrashRepo.restore(trashEntry.id); await refreshData(); } : null,
          });
        });
      });
    }
  };

  container.innerHTML = `
    <div class="section-stack page-enter">
      <div class="page-header">
        <div>
          <h1 class="page-header-title">${escapeHtml(t('labourManagement'))}</h1>
          <p class="page-header-desc">${escapeHtml(t('labourManagementDesc'))}</p>
        </div>
        <div class="page-header-actions">
          <button type="button" class="btn btn-secondary" id="new-worker-btn">${icon('userPlus', 16)} ${escapeHtml(t('addWorker'))}</button>
          <button type="button" class="btn btn-primary" id="new-payment-btn">${icon('wallet', 16)} ${escapeHtml(t('recordPayment'))}</button>
        </div>
      </div>

      <div class="kpi-grid" id="labour-kpi-row"></div>

      <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px;">
        <div class="tabs-bar">
          <button type="button" class="tab-btn ${labourTab === 'workers' ? 'active' : ''}" data-ltab="workers">${icon('labour', 15)} ${escapeHtml(t('workerDirectory'))}</button>
          <button type="button" class="tab-btn ${labourTab === 'payments' ? 'active' : ''}" data-ltab="payments">${icon('wallet', 15)} ${escapeHtml(t('paymentHistory'))}</button>
        </div>
      </div>

      <div class="toolbar">
        <div class="toolbar-group">
          <div class="search-box">
            ${icon('search', 16)}
            <input type="search" class="form-control" id="lab-search" placeholder="${escapeHtml(t('search'))}" value="${escapeHtml(labourFilter.query)}" />
          </div>
          <select class="form-control filter-select" id="lab-proj-filter">
            <option value="all">${escapeHtml(t('allProjects'))}</option>
            ${state.projects.map((p) => `<option value="${escapeHtml(p.id)}" ${labourFilter.projectId === p.id ? 'selected' : ''}>${escapeHtml(p.houseNumber)} · ${escapeHtml(p.name)}</option>`).join('')}
          </select>
        </div>
      </div>

      <div id="labour-main-area"></div>
    </div>
  `;

  container.querySelector('#new-worker-btn').addEventListener('click', () => openWorkerModal({ state, t, onSaved: refreshData }));
  container.querySelector('#new-payment-btn').addEventListener('click', () => openPaymentModal({ state, t, onSaved: refreshData }));
  container.querySelectorAll('[data-ltab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      labourTab = btn.dataset.ltab;
      container.querySelectorAll('[data-ltab]').forEach((b) => b.classList.toggle('active', b.dataset.ltab === labourTab));
      renderContent();
    });
  });
  container.querySelector('#lab-search').addEventListener('input', (e) => { labourFilter.query = e.target.value; renderContent(); });
  container.querySelector('#lab-proj-filter').addEventListener('change', (e) => { labourFilter.projectId = e.target.value; renderContent(); });

  renderContent();
}
