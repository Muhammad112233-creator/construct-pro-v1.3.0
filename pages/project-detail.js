/* ==========================================================================
   CONSTRUCT PRO — Complete Construction Project Detail & History View
   ========================================================================== */

import { icon } from '../components/icons.js';
import { confirmDialog } from '../components/modal.js';
import { showToast } from '../components/toast.js';
import { getStatusBadge } from '../components/project-card.js';
import { openLightbox } from '../components/file-preview.js';
import { AttachmentsRepo, ProjectsRepo, TrashRepo } from '../database/repositories.js';
import { optimizeImageFile } from '../utils/image-optimizer.js';
import { computeProjectFinance, buildUnifiedTransactions } from '../utils/finance.js';
import { escapeHtml, formatDate, formatDateTime, formatPKR } from '../utils/formatters.js';
import { renderCustomFieldsSummary } from '../utils/config-helper.js';
import { printStructuredSheet } from '../reports/print-view.js';
import { openProjectModal } from './projects.js';
import { openMaterialModal } from './materials.js';
import { openWorkerModal, openPaymentModal, openAttendanceModal } from './labour.js';
import { openExpenseModal } from './expenses.js';
import { openFeeModal, renderFeesModuleView } from './fees.js';
import { openAttachmentEditModal } from './gallery.js';

let activeProjectTab = 'timeline';

export function renderProjectDetailPage(container, ctx, params = {}) {
  const { state, t, navigate, refreshData } = ctx;
  const project = state.projects.find((p) => p.id === params.id);

  if (!project) {
    container.innerHTML = `
      <div class="empty-state page-enter">
        <div class="empty-state-icon">${icon('projects', 28)}</div>
        <h3 class="empty-state-title">${escapeHtml(t('noRecords'))}</h3>
        <button type="button" class="btn btn-primary" id="back-to-projects">${escapeHtml(t('projects'))}</button>
      </div>
    `;
    container.querySelector('#back-to-projects')?.addEventListener('click', () => navigate('projects'));
    return;
  }

  const pf = computeProjectFinance(project, state);
  const projectAttachments = state.attachments.filter((a) => a.projectId === project.id);
  const attachmentMap = new Map(projectAttachments.map((a) => [a.id, a]));
  const coverAtt = project.coverAttachmentId ? attachmentMap.get(project.coverAttachmentId) : null;
  const timeline = buildUnifiedTransactions(state, { projectId: project.id });

  const renderTabBody = () => {
    const bodyEl = container.querySelector('#proj-detail-tab-body');
    if (activeProjectTab === 'timeline') {
      if (!timeline.length) {
        bodyEl.innerHTML = `<div class="empty-state"><p class="empty-state-desc">${escapeHtml(t('noTransactionsYet'))}</p></div>`;
        return;
      }
      bodyEl.innerHTML = `
        <div class="card">
          <div class="card-header">
            <h3 class="card-title">${icon('calendar', 18)} ${escapeHtml(t('projectHistory'))} (${timeline.length})</h3>
          </div>
          <div class="card-body">
            <div class="tx-feed">
              ${timeline.map((tx) => `
                <div class="tx-row">
                  <div class="tx-left">
                    <div class="tx-dot ${tx.type}">
                      ${icon(tx.type === 'material' ? 'materials' : tx.type === 'labour' ? 'labour' : tx.type === 'fee' ? 'fees' : 'expenses', 18)}
                    </div>
                    <div style="min-width:0;">
                      <div class="tx-title">${escapeHtml(tx.title)}</div>
                      <div class="tx-sub">${escapeHtml(formatDate(tx.date, ctx.lang))} · ${escapeHtml(tx.sublabel || '')}</div>
                    </div>
                  </div>
                  <div style="display:flex;align-items:center;gap:8px;">
                    ${
                      tx.attachmentId && attachmentMap.get(tx.attachmentId)
                        ? `<button type="button" class="receipt-thumb-btn" data-view-att="${escapeHtml(tx.attachmentId)}"><img src="${attachmentMap.get(tx.attachmentId).thumbnailUrl}" alt="Receipt" /></button>`
                        : ''
                    }
                    <div class="tx-amount num">${escapeHtml(formatPKR(tx.amount))}</div>
                    <button type="button" class="btn btn-secondary btn-icon btn-sm" data-tl-edit-type="${escapeHtml(tx.type)}" data-tl-edit-id="${escapeHtml(tx.id)}" title="${escapeHtml(t('edit'))}">${icon('edit', 13)}</button>
                  </div>
                </div>
              `).join('')}
            </div>
          </div>
        </div>
      `;
      bodyEl.querySelectorAll('[data-view-att]').forEach((b) => {
        b.addEventListener('click', () => openLightbox(attachmentMap.get(b.dataset.viewAtt)));
      });
      bodyEl.querySelectorAll('[data-tl-edit-id]').forEach((b) => {
        b.addEventListener('click', () => {
          const kind = b.dataset.tlEditType;
          const id = b.dataset.tlEditId;
          if (kind === 'material') {
            const rec = pf.materials.find((m) => m.id === id);
            if (rec) openMaterialModal({ existing: rec, state, t, onSaved: refreshData });
          } else if (kind === 'labour') {
            const pay = pf.payments.find((p) => p.id === id);
            if (pay) openPaymentModal({ existing: pay, state, t, onSaved: refreshData });
          } else if (kind === 'expense') {
            const exp = pf.expenses.find((e) => e.id === id);
            if (exp) openExpenseModal({ existing: exp, state, t, onSaved: refreshData });
          } else if (kind === 'fee') {
            const fee = pf.fees.find((f) => f.id === id);
            if (fee) openFeeModal({ existing: fee, lockProject: true, state, t, onSaved: refreshData });
          }
        });
      });
    } else if (activeProjectTab === 'materials') {
      bodyEl.innerHTML = `
        <div style="display:flex;justify-content:flex-end;margin-bottom:12px;">
          <button type="button" class="btn btn-primary btn-sm" id="pd-add-mat">${icon('plus', 15)} ${escapeHtml(t('addMaterial'))}</button>
        </div>
        ${
          pf.materials.length
            ? `<div class="table-container"><table class="data-table"><thead><tr><th>${escapeHtml(t('date'))}</th><th>${escapeHtml(t('materialName'))}</th><th>${escapeHtml(t('quantity'))}</th><th class="num">${escapeHtml(t('totalPrice'))}</th><th>${escapeHtml(t('status'))}</th><th>${escapeHtml(t('receipt'))}</th><th>${escapeHtml(t('actions'))}</th></tr></thead><tbody>
              ${pf.materials.map((m) => {
                const att = m.attachmentId ? attachmentMap.get(m.attachmentId) : null;
                return `<tr><td>${escapeHtml(formatDate(m.purchaseDate, ctx.lang))}</td><td><div class="fw-600">${escapeHtml(m.name)}</div><div class="fs-xs text-muted">${escapeHtml(m.supplier || '')}</div></td><td class="num">${m.quantity} ${escapeHtml(m.unit)}</td><td class="num fw-700">${escapeHtml(formatPKR(m.totalPrice))}</td><td><span class="badge ${m.paymentStatus === 'paid' ? 'badge-success' : m.paymentStatus === 'partial' ? 'badge-warning' : 'badge-danger'}">${escapeHtml(t(m.paymentStatus))}</span></td><td>${att ? `<button type="button" class="receipt-thumb-btn" data-view-att="${escapeHtml(att.id)}"><img src="${att.thumbnailUrl || att.dataUrl}" alt="Receipt" /></button>` : '—'}</td><td><div class="table-actions"><button type="button" class="btn btn-secondary btn-icon btn-sm" data-pd-edit-mat="${escapeHtml(m.id)}" title="${escapeHtml(t('edit'))}">${icon('edit', 13)}</button><button type="button" class="btn btn-danger-soft btn-icon btn-sm" data-pd-del-mat="${escapeHtml(m.id)}" title="${escapeHtml(t('delete'))}">${icon('trash', 13)}</button></div></td></tr>`;
              }).join('')}
              </tbody></table></div>`
            : `<div class="empty-state"><p class="empty-state-desc">${escapeHtml(t('noRecords'))}</p></div>`
        }
      `;
      bodyEl.querySelector('#pd-add-mat')?.addEventListener('click', () => openMaterialModal({ defaultProjectId: project.id, state, t, onSaved: refreshData }));
      bodyEl.querySelectorAll('[data-view-att]').forEach((b) => {
        b.addEventListener('click', () => openLightbox(attachmentMap.get(b.dataset.viewAtt)));
      });
      bodyEl.querySelectorAll('[data-pd-edit-mat]').forEach((b) => {
        b.addEventListener('click', () => {
          const rec = pf.materials.find((m) => m.id === b.dataset.pdEditMat);
          if (rec) openMaterialModal({ existing: rec, state, t, onSaved: refreshData });
        });
      });
      bodyEl.querySelectorAll('[data-pd-del-mat]').forEach((b) => {
        b.addEventListener('click', async () => {
          const rec = pf.materials.find((m) => m.id === b.dataset.pdDelMat);
          if (!rec) return;
          const ok = await confirmDialog({
            title: t('confirmDelete'),
            message: `Move material "${rec.name}" to Recently Deleted?`,
            confirmLabel: t('delete'),
            cancelLabel: t('cancel'),
          });
          if (!ok) return;
          const trashEntry = await TrashRepo.moveMaterialToTrash(rec.id);
          await refreshData();
          showToast({
            type: 'info',
            title: 'Material moved to Recently Deleted',
            actionLabel: trashEntry ? t('undo') : '',
            onAction: trashEntry ? async () => { await TrashRepo.restore(trashEntry.id); await refreshData(); } : null,
          });
        });
      });
    } else if (activeProjectTab === 'labour') {
      bodyEl.innerHTML = `
        <div style="display:flex;justify-content:flex-end;gap:8px;margin-bottom:12px;">
          <button type="button" class="btn btn-secondary btn-sm" id="pd-add-wrk">${icon('userPlus', 15)} ${escapeHtml(t('addWorker'))}</button>
          <button type="button" class="btn btn-primary btn-sm" id="pd-add-pay">${icon('wallet', 15)} ${escapeHtml(t('recordPayment'))}</button>
        </div>
        ${
          pf.workerSummaries.length
            ? `<div class="table-container"><table class="data-table"><thead><tr><th>${escapeHtml(t('workerName'))}</th><th>${escapeHtml(t('designation'))}</th><th class="num">${escapeHtml(t('workingDays'))}</th><th class="num">${escapeHtml(t('totalLabourCost'))}</th><th class="num">${escapeHtml(t('amountPaid'))}</th><th class="num">${escapeHtml(t('remainingBalance'))}</th><th>${escapeHtml(t('actions'))}</th></tr></thead><tbody>
              ${pf.workerSummaries.map((ws) => `<tr><td class="fw-600">${escapeHtml(ws.worker.name)}</td><td>${escapeHtml(ws.worker.designation)}</td><td class="num">${ws.worker.workingDays || 0}</td><td class="num">${escapeHtml(formatPKR(ws.totalLabourCost))}</td><td class="num text-success">${escapeHtml(formatPKR(ws.totalPaid))}</td><td class="num fw-700 ${ws.outstandingBalance > 0 ? 'text-warning' : ''}">${escapeHtml(formatPKR(ws.outstandingBalance))}</td><td><div class="table-actions"><button type="button" class="btn btn-primary btn-sm" data-pd-pay="${escapeHtml(ws.worker.id)}">Pay</button><button type="button" class="btn btn-secondary btn-sm" data-pd-att="${escapeHtml(ws.worker.id)}">Att</button><button type="button" class="btn btn-secondary btn-icon btn-sm" data-pd-edit-wrk="${escapeHtml(ws.worker.id)}" title="${escapeHtml(t('edit'))}">${icon('edit', 13)}</button><button type="button" class="btn btn-danger-soft btn-icon btn-sm" data-pd-del-wrk="${escapeHtml(ws.worker.id)}" title="${escapeHtml(t('delete'))}">${icon('trash', 13)}</button></div></td></tr>`).join('')}
              </tbody></table></div>`
            : `<div class="empty-state"><p class="empty-state-desc">${escapeHtml(t('noRecords'))}</p></div>`
        }
      `;
      bodyEl.querySelector('#pd-add-wrk')?.addEventListener('click', () => openWorkerModal({ defaultProjectId: project.id, state, t, onSaved: refreshData }));
      bodyEl.querySelector('#pd-add-pay')?.addEventListener('click', () => openPaymentModal({ defaultProjectId: project.id, state, t, onSaved: refreshData }));
      bodyEl.querySelectorAll('[data-pd-pay]').forEach((b) => {
        b.addEventListener('click', () => openPaymentModal({ defaultWorkerId: b.dataset.pdPay, state, t, onSaved: refreshData }));
      });
      bodyEl.querySelectorAll('[data-pd-att]').forEach((b) => {
        b.addEventListener('click', () => {
          const w = pf.workers.find((x) => x.id === b.dataset.pdAtt);
          if (w) openAttendanceModal({ worker: w, t, onSaved: refreshData });
        });
      });
      bodyEl.querySelectorAll('[data-pd-edit-wrk]').forEach((b) => {
        b.addEventListener('click', () => {
          const w = pf.workers.find((x) => x.id === b.dataset.pdEditWrk);
          if (w) openWorkerModal({ existing: w, state, t, onSaved: refreshData });
        });
      });
      bodyEl.querySelectorAll('[data-pd-del-wrk]').forEach((b) => {
        b.addEventListener('click', async () => {
          const w = pf.workers.find((x) => x.id === b.dataset.pdDelWrk);
          if (!w) return;
          const ok = await confirmDialog({
            title: t('confirmDelete'),
            message: `Move worker "${w.name}" and all their payments to Recently Deleted?`,
            confirmLabel: t('delete'),
            cancelLabel: t('cancel'),
          });
          if (!ok) return;
          const trashEntry = await TrashRepo.moveWorkerToTrash(w.id);
          await refreshData();
          showToast({
            type: 'info',
            title: 'Worker moved to Recently Deleted',
            actionLabel: trashEntry ? t('undo') : '',
            onAction: trashEntry ? async () => { await TrashRepo.restore(trashEntry.id); await refreshData(); } : null,
          });
        });
      });
    } else if (activeProjectTab === 'expenses') {
      bodyEl.innerHTML = `
        <div style="display:flex;justify-content:flex-end;margin-bottom:12px;">
          <button type="button" class="btn btn-primary btn-sm" id="pd-add-exp">${icon('plus', 15)} ${escapeHtml(t('addDailyExpense'))}</button>
        </div>
        ${
          pf.expenses.length
            ? `<div class="table-container"><table class="data-table"><thead><tr><th>${escapeHtml(t('date'))}</th><th>${escapeHtml(t('category'))}</th><th>${escapeHtml(t('description'))}</th><th class="num">${escapeHtml(t('amount'))}</th><th>${escapeHtml(t('receipt'))}</th><th>${escapeHtml(t('actions'))}</th></tr></thead><tbody>
              ${pf.expenses.map((e) => {
                const att = e.attachmentId ? attachmentMap.get(e.attachmentId) : null;
                return `<tr><td>${escapeHtml(formatDate(e.date, ctx.lang))}</td><td><span class="badge badge-neutral">${escapeHtml(t(`exp_${e.category}`))}</span></td><td>${escapeHtml(e.description)}</td><td class="num fw-700">${escapeHtml(formatPKR(e.amount))}</td><td>${att ? `<button type="button" class="receipt-thumb-btn" data-view-att="${escapeHtml(att.id)}"><img src="${att.thumbnailUrl || att.dataUrl}" alt="Receipt" /></button>` : '—'}</td><td><div class="table-actions"><button type="button" class="btn btn-secondary btn-icon btn-sm" data-pd-edit-exp="${escapeHtml(e.id)}" title="${escapeHtml(t('edit'))}">${icon('edit', 13)}</button><button type="button" class="btn btn-danger-soft btn-icon btn-sm" data-pd-del-exp="${escapeHtml(e.id)}" title="${escapeHtml(t('delete'))}">${icon('trash', 13)}</button></div></td></tr>`;
              }).join('')}
              </tbody></table></div>`
            : `<div class="empty-state"><p class="empty-state-desc">${escapeHtml(t('noRecords'))}</p></div>`
        }
      `;
      bodyEl.querySelector('#pd-add-exp')?.addEventListener('click', () => openExpenseModal({ defaultProjectId: project.id, state, t, onSaved: refreshData }));
      bodyEl.querySelectorAll('[data-view-att]').forEach((b) => {
        b.addEventListener('click', () => openLightbox(attachmentMap.get(b.dataset.viewAtt)));
      });
      bodyEl.querySelectorAll('[data-pd-edit-exp]').forEach((b) => {
        b.addEventListener('click', () => {
          const exp = pf.expenses.find((e) => e.id === b.dataset.pdEditExp);
          if (exp) openExpenseModal({ existing: exp, state, t, onSaved: refreshData });
        });
      });
      bodyEl.querySelectorAll('[data-pd-del-exp]').forEach((b) => {
        b.addEventListener('click', async () => {
          const exp = pf.expenses.find((e) => e.id === b.dataset.pdDelExp);
          if (!exp) return;
          const ok = await confirmDialog({
            title: t('confirmDelete'),
            message: `Move expense "${exp.description}" to Recently Deleted?`,
            confirmLabel: t('delete'),
            cancelLabel: t('cancel'),
          });
          if (!ok) return;
          const trashEntry = await TrashRepo.moveExpenseToTrash(exp.id);
          await refreshData();
          showToast({
            type: 'info',
            title: 'Expense moved to Recently Deleted',
            actionLabel: trashEntry ? t('undo') : '',
            onAction: trashEntry ? async () => { await TrashRepo.restore(trashEntry.id); await refreshData(); } : null,
          });
        });
      });
    } else if (activeProjectTab === 'fees') {
      renderFeesModuleView(bodyEl, {
        state,
        lang: ctx.lang,
        t,
        refreshData,
        navigate,
        lockedProjectId: project.id,
      });
    } else if (activeProjectTab === 'photos') {
      bodyEl.innerHTML = `
        <div style="display:flex;justify-content:flex-end;margin-bottom:12px;">
          <label class="btn btn-primary btn-sm" style="cursor:pointer;">
            <input type="file" accept="image/*" multiple id="pd-upload-photos" class="sr-only" />
            ${icon('upload', 15)} ${escapeHtml(t('uploadPhotos'))}
          </label>
        </div>
        ${
          projectAttachments.length
            ? `<div class="gallery-grid">${projectAttachments.map((att) => `
                <div class="gallery-card">
                  <div class="gallery-thumb" data-open-lb="${escapeHtml(att.id)}">
                    <img src="${att.thumbnailUrl || att.dataUrl}" loading="lazy" alt="${escapeHtml(att.caption || att.fileName)}" />
                  </div>
                  <div class="gallery-body">
                    <div class="fw-600 fs-sm" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(att.caption || att.fileName)}</div>
                    <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
                      <span class="fs-xs text-muted">${escapeHtml(formatDate(att.updatedAt || att.createdAt, ctx.lang))}</span>
                      <div style="display:flex;gap:4px;">
                        <button type="button" class="btn btn-secondary btn-icon btn-sm" data-pd-edit-att="${escapeHtml(att.id)}" title="${escapeHtml(t('edit'))}">${icon('edit', 13)}</button>
                        <button type="button" class="btn btn-danger-soft btn-icon btn-sm" data-pd-del-att="${escapeHtml(att.id)}" title="${escapeHtml(t('delete'))}">${icon('trash', 13)}</button>
                      </div>
                    </div>
                  </div>
                </div>
              `).join('')}</div>`
            : `<div class="empty-state"><p class="empty-state-desc">${escapeHtml(t('noRecords'))}</p></div>`
        }
      `;
      bodyEl.querySelector('#pd-upload-photos')?.addEventListener('change', async (e) => {
        const files = Array.from(e.target.files || []);
        if (!files.length) return;
        for (const f of files) {
          const opt = await optimizeImageFile(f);
          await AttachmentsRepo.save({
            projectId: project.id,
            type: 'site_photo',
            caption: f.name,
            ...opt,
          });
        }
        showToast({ type: 'success', title: 'Photos Added', message: `${files.length} compressed photo(s) saved.` });
        await refreshData();
      });
      bodyEl.querySelectorAll('[data-open-lb]').forEach((el) => {
        el.addEventListener('click', () => openLightbox(attachmentMap.get(el.dataset.openLb)));
      });
      bodyEl.querySelectorAll('[data-pd-edit-att]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const att = attachmentMap.get(btn.dataset.pdEditAtt);
          if (att) openAttachmentEditModal({ attachment: att, state, t, onSaved: refreshData });
        });
      });
      bodyEl.querySelectorAll('[data-pd-del-att]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const ok = await confirmDialog({
            title: t('confirmDelete'),
            message: 'Move this photo to Recently Deleted?',
            confirmLabel: t('delete'),
            cancelLabel: t('cancel'),
          });
          if (!ok) return;
          const trashEntry = await TrashRepo.moveAttachmentToTrash(btn.dataset.pdDelAtt);
          await refreshData();
          showToast({
            type: 'info',
            title: 'Photo moved to Recently Deleted',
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
        <div style="display:flex;align-items:center;gap:12px;">
          <button type="button" class="btn btn-secondary btn-icon" id="pd-back-btn" title="Back">${icon('chevronLeft', 18)}</button>
          <div>
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
              <span class="house-chip">${escapeHtml(project.houseNumber)}</span>
              ${project.refNo ? `<span class="badge badge-neutral">${escapeHtml(project.refNo)}</span>` : ''}
              ${getStatusBadge(project.status, t, state)}
              <span class="fs-xs text-muted">${escapeHtml(t('lastModified'))}: <strong>${escapeHtml(formatDateTime(project.updatedAt || project.createdAt, ctx.lang))}</strong></span>
            </div>
            <h1 class="page-header-title" style="margin-top:4px;">${escapeHtml(project.name)}</h1>
            <p class="page-header-desc">
              ${escapeHtml(project.clientName)} ${project.clientPhone ? `· ${escapeHtml(project.clientPhone)}` : ''} · ${escapeHtml([project.phaseBlock, project.location].filter(Boolean).join(', ') || '—')}
            </p>
          </div>
        </div>
        <div class="page-header-actions">
          <button type="button" class="btn btn-secondary btn-sm" id="pd-print-btn">${icon('printer', 15)} ${escapeHtml(t('printDocument'))}</button>
          <button type="button" class="btn btn-teal btn-sm" id="pd-report-btn">${icon('reports', 15)} ${escapeHtml(t('viewReports'))}</button>
          ${
            project.status === 'archived'
              ? `<button type="button" class="btn btn-secondary btn-sm" id="pd-restore-btn">${icon('restore', 15)} ${escapeHtml(t('restore'))}</button>`
              : `<button type="button" class="btn btn-secondary btn-sm" id="pd-archive-btn">${icon('archive', 15)} ${escapeHtml(t('archive'))}</button>`
          }
          <button type="button" class="btn btn-secondary btn-sm" id="pd-edit-btn">${icon('edit', 15)} ${escapeHtml(t('edit'))}</button>
          <button type="button" class="btn btn-danger-soft btn-sm" id="pd-delete-btn">${icon('trash', 15)} ${escapeHtml(t('delete'))}</button>
        </div>
      </div>

      ${
        coverAtt || project.description || project.notes || (project.customFields && project.customFields.length)
          ? `
        <div class="card">
          <div class="card-body" style="display:flex;flex-wrap:wrap;gap:16px;align-items:center;">
            ${
              coverAtt
                ? `<img src="${coverAtt.thumbnailUrl || coverAtt.dataUrl}" style="width:110px;height:82px;object-fit:cover;border-radius:10px;cursor:pointer;" id="pd-cover-img" alt="Project cover" />`
                : ''
            }
            <div style="flex:1;min-width:220px;">
              ${project.description ? `<p class="fw-500" style="margin-bottom:6px;">${escapeHtml(project.description)}</p>` : ''}
              <div class="fs-xs text-muted" style="display:flex;flex-wrap:wrap;gap:14px;">
                <span>${escapeHtml(t('startDate'))}: <strong>${escapeHtml(formatDate(project.startDate, ctx.lang))}</strong></span>
                <span>${escapeHtml(t('expectedCompletionDate'))}: <strong>${escapeHtml(formatDate(project.expectedCompletionDate, ctx.lang))}</strong></span>
                ${project.actualCompletionDate ? `<span>${escapeHtml(t('actualCompletionDate'))}: <strong>${escapeHtml(formatDate(project.actualCompletionDate, ctx.lang))}</strong></span>` : ''}
              </div>
              ${project.notes ? `<p class="fs-xs text-muted" style="margin-top:6px;">${escapeHtml(project.notes)}</p>` : ''}
              ${project.customFields?.length ? `<div style="margin-top:8px;display:flex;gap:6px;flex-wrap:wrap;">${renderCustomFieldsSummary(project.customFields)}</div>` : ''}
            </div>
          </div>
        </div>
      `
          : ''
      }

      <div class="kpi-grid">
        <div class="kpi-card tone-navy">
          <div class="kpi-label">${escapeHtml(t('estimatedBudget'))}</div>
          <div class="kpi-value num">${escapeHtml(formatPKR(pf.estimatedBudget))}</div>
          <div class="kpi-meta">${pf.utilizationPct}% used</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">${escapeHtml(t('totalExpenditure'))}</div>
          <div class="kpi-value num">${escapeHtml(formatPKR(pf.totalExpenditure))}</div>
          <div class="kpi-meta">Mat: ${escapeHtml(formatPKR(pf.materialTotal, { compact: true }))} · Lab: ${escapeHtml(formatPKR(pf.labourCost, { compact: true }))} · Exp: ${escapeHtml(formatPKR(pf.dailyExpenseTotal, { compact: true }))} · Fee: ${escapeHtml(formatPKR(pf.feesTotal, { compact: true }))}</div>
        </div>
        <div class="kpi-card ${pf.remainingBudget < 0 ? 'tone-danger' : 'tone-success'}">
          <div class="kpi-label">${escapeHtml(pf.remainingBudget < 0 ? t('overBudget') : t('remainingBudget'))}</div>
          <div class="kpi-value num">${escapeHtml(formatPKR(Math.abs(pf.remainingBudget)))}</div>
          ${pf.refundableDeposits > 0 ? `<div class="kpi-meta">${escapeHtml(t('refundableDepositsTotal'))}: ${escapeHtml(formatPKR(pf.refundableDeposits, { compact: true }))}</div>` : ''}
        </div>
        <div class="kpi-card tone-warning">
          <div class="kpi-label">${escapeHtml(t('outstandingPayables'))}</div>
          <div class="kpi-value num">${escapeHtml(formatPKR(pf.totalOutstandingPayables))}</div>
          <div class="kpi-meta">Mat: ${escapeHtml(formatPKR(pf.materialOutstanding))} · Lab: ${escapeHtml(formatPKR(pf.labourOutstanding))} · Fee: ${escapeHtml(formatPKR(pf.feesRemaining))}</div>
        </div>
      </div>

      <div class="tabs-bar">
        <button type="button" class="tab-btn ${activeProjectTab === 'timeline' ? 'active' : ''}" data-ptab="timeline">${escapeHtml(t('timelineSummary'))}</button>
        <button type="button" class="tab-btn ${activeProjectTab === 'materials' ? 'active' : ''}" data-ptab="materials">${escapeHtml(t('materials'))} (${pf.materials.length})</button>
        <button type="button" class="tab-btn ${activeProjectTab === 'labour' ? 'active' : ''}" data-ptab="labour">${escapeHtml(t('labour'))} (${pf.workers.length})</button>
        <button type="button" class="tab-btn ${activeProjectTab === 'expenses' ? 'active' : ''}" data-ptab="expenses">${escapeHtml(t('expenses'))} (${pf.expenses.length})</button>
        <button type="button" class="tab-btn ${activeProjectTab === 'fees' ? 'active' : ''}" data-ptab="fees">${escapeHtml(t('fees'))} (${pf.fees.length})</button>
        <button type="button" class="tab-btn ${activeProjectTab === 'photos' ? 'active' : ''}" data-ptab="photos">${escapeHtml(t('photosReceipts'))} (${projectAttachments.length})</button>
      </div>

      <div id="proj-detail-tab-body"></div>
    </div>
  `;

  container.querySelector('#pd-back-btn').addEventListener('click', () => navigate('projects'));
  container.querySelector('#pd-cover-img')?.addEventListener('click', () => openLightbox(coverAtt));
  container.querySelector('#pd-report-btn').addEventListener('click', () => navigate('reports', { projectId: project.id }));
  container.querySelector('#pd-print-btn')?.addEventListener('click', () => {
    printStructuredSheet({
      title: 'Project Financial Summary',
      subtitle: `${project.houseNumber} — ${project.name}`,
      refNo: project.refNo || project.houseNumber,
      metaRows: [
        ['Client', `${project.clientName}${project.clientPhone ? ` (${project.clientPhone})` : ''}`],
        ['Location / Phase', [project.phaseBlock, project.location].filter(Boolean).join(', ') || '—'],
        ['Status', String(project.status).toUpperCase()],
        ['Estimated Budget', formatPKR(pf.estimatedBudget)],
        ['Total Expenditure', formatPKR(pf.totalExpenditure)],
        ['Remaining Budget', formatPKR(pf.remainingBudget)],
        ['Outstanding Payables', formatPKR(pf.totalOutstandingPayables)],
      ],
      tableHeaders: ['Date', 'Type', 'Title', 'Details', 'Amount'],
      tableRows: timeline.slice(0, 120).map((tx) => [
        formatDate(tx.date),
        tx.type.toUpperCase(),
        tx.title,
        tx.sublabel || '—',
        formatPKR(tx.amount),
      ]),
      totalsRow: ['TOTAL EXPENDITURE', '', '', '', formatPKR(pf.totalExpenditure)],
      customFields: project.customFields || [],
    });
  });
  container.querySelector('#pd-archive-btn')?.addEventListener('click', async () => {
    const ok = await confirmDialog({
      title: t('archive'),
      message: 'Archive this project? All records and receipts remain safely stored and can be restored anytime.',
      confirmLabel: t('archive'),
      cancelLabel: t('cancel'),
    });
    if (!ok) return;
    await ProjectsRepo.archive(project.id);
    showToast({ type: 'info', title: t('projectArchived') });
    await refreshData();
  });
  container.querySelector('#pd-restore-btn')?.addEventListener('click', async () => {
    await ProjectsRepo.restore(project.id);
    showToast({ type: 'success', title: t('projectRestored') });
    await refreshData();
  });
  container.querySelector('#pd-edit-btn').addEventListener('click', () => openProjectModal({ existing: project, attachments: state.attachments, state, t, onSaved: refreshData }));
  container.querySelector('#pd-delete-btn').addEventListener('click', async () => {
    const ok = await confirmDialog({
      title: t('confirmDelete'),
      message: `Move "${project.houseNumber} - ${project.name}" along with ${pf.materials.length} materials, ${pf.workers.length} workers, ${pf.payments.length} payments, ${pf.expenses.length} expenses, ${pf.fees.length} fees, and ${projectAttachments.length} photos to Recently Deleted?`,
      confirmLabel: t('delete'),
      cancelLabel: t('cancel'),
      requireText: project.houseNumber,
    });
    if (!ok) return;
    const trashEntry = await TrashRepo.moveProjectToTrash(project.id);
    await refreshData();
    showToast({
      type: 'info',
      title: 'Project moved to Recently Deleted',
      message: project.houseNumber,
      actionLabel: trashEntry ? t('undo') : '',
      onAction: trashEntry ? async () => { await TrashRepo.restore(trashEntry.id); await refreshData(); } : null,
    });
    navigate('projects');
  });

  container.querySelectorAll('[data-ptab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeProjectTab = btn.dataset.ptab;
      container.querySelectorAll('[data-ptab]').forEach((b) => b.classList.toggle('active', b.dataset.ptab === activeProjectTab));
      renderTabBody();
    });
  });

  renderTabBody();
}
