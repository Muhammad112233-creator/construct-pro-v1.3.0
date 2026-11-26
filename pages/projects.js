/* ==========================================================================
   CONSTRUCT PRO — Stage 5: Construction Project Management
   ========================================================================== */

import { icon } from '../components/icons.js';
import { openModal, confirmDialog } from '../components/modal.js';
import { showToast } from '../components/toast.js';
import { renderProjectCard } from '../components/project-card.js';
import { mountAttachmentUploader } from '../components/file-preview.js';
import { ProjectsRepo } from '../database/repositories.js';
import { computeProjectFinance } from '../utils/finance.js';
import { validateProject } from '../utils/validators.js';
import { escapeHtml, formatDateTime, todayISO } from '../utils/formatters.js';
import { getCustomConfig, resolveConfigLabel, renderCustomFieldsSection, bindCustomFieldsEditor } from '../utils/config-helper.js';

export function openProjectModal({ existing = null, attachments = [], state = null, t, onSaved } = {}) {
  const existingCover = existing?.coverAttachmentId
    ? attachments.find((a) => a.id === existing.coverAttachmentId) || null
    : null;
  const statuses = getCustomConfig(state).projectStatuses;

  const bodyHtml = `
    <form id="project-form" class="form-grid" novalidate>
      <div class="form-group">
        <label class="form-label">${escapeHtml(t('houseNumber'))} <span class="req">*</span></label>
        <input type="text" name="houseNumber" class="form-control" placeholder="e.g. Plot 42-B / House #118" value="${escapeHtml(existing?.houseNumber || '')}" required />
      </div>
      <div class="form-group">
        <label class="form-label">${escapeHtml(t('projectStatus'))}</label>
        <select name="status" class="form-control">
          ${statuses
            .map(
              (st) =>
                `<option value="${escapeHtml(st.id)}" ${(existing?.status || 'active') === st.id ? 'selected' : ''}>${escapeHtml(resolveConfigLabel(state, 'projectStatuses', st.id, t))}</option>`
            )
            .join('')}
        </select>
      </div>

      <div class="form-group form-span-2">
        <label class="form-label">${escapeHtml(t('projectName'))} <span class="req">*</span></label>
        <input type="text" name="name" class="form-control" placeholder="e.g. 1 Kanal Contemporary Villa" value="${escapeHtml(existing?.name || '')}" required />
      </div>

      <div class="form-group">
        <label class="form-label">${escapeHtml(t('clientName'))} <span class="req">*</span></label>
        <input type="text" name="clientName" class="form-control" placeholder="Client full name" value="${escapeHtml(existing?.clientName || '')}" required />
      </div>
      <div class="form-group">
        <label class="form-label">${escapeHtml(t('clientPhone'))}</label>
        <input type="tel" name="clientPhone" class="form-control" placeholder="0300-1234567" value="${escapeHtml(existing?.clientPhone || '')}" />
      </div>

      <div class="form-group">
        <label class="form-label">${escapeHtml(t('location'))}</label>
        <input type="text" name="location" class="form-control" placeholder="e.g. Lahore" value="${escapeHtml(existing?.location || '')}" />
      </div>
      <div class="form-group">
        <label class="form-label">${escapeHtml(t('phaseBlock'))}</label>
        <input type="text" name="phaseBlock" class="form-control" placeholder="e.g. DHA Phase 6, Block H" value="${escapeHtml(existing?.phaseBlock || '')}" />
      </div>

      <div class="form-group">
        <label class="form-label">${escapeHtml(t('estimatedBudget'))} <span class="req">*</span></label>
        <input type="number" name="estimatedBudget" class="form-control" min="0" step="1000" placeholder="15000000" value="${escapeHtml(existing?.estimatedBudget ?? '')}" required />
      </div>
      <div class="form-group">
        <label class="form-label">${escapeHtml(t('startDate'))}</label>
        <input type="date" name="startDate" class="form-control" value="${escapeHtml(existing?.startDate || todayISO())}" />
      </div>

      <div class="form-group">
        <label class="form-label">${escapeHtml(t('expectedCompletionDate'))}</label>
        <input type="date" name="expectedCompletionDate" class="form-control" value="${escapeHtml(existing?.expectedCompletionDate || '')}" />
      </div>
      <div class="form-group">
        <label class="form-label">${escapeHtml(t('actualCompletionDate'))}</label>
        <input type="date" name="actualCompletionDate" class="form-control" value="${escapeHtml(existing?.actualCompletionDate || '')}" />
      </div>

      <div class="form-group form-span-2">
        <label class="form-label">${escapeHtml(t('projectDescription'))}</label>
        <textarea name="description" class="form-control" rows="2" placeholder="Grey structure, finishing, basement details...">${escapeHtml(existing?.description || '')}</textarea>
      </div>

      <div class="form-group form-span-2">
        <label class="form-label">${escapeHtml(t('notes'))}</label>
        <textarea name="notes" class="form-control" rows="2">${escapeHtml(existing?.notes || '')}</textarea>
      </div>

      ${renderCustomFieldsSection(existing?.customFields || [], t)}
      <div class="form-span-2" id="project-cover-uploader"></div>
      ${existing?.refNo || existing?.updatedAt ? `<div class="form-span-2 fs-xs text-muted">${existing?.refNo ? `<strong>${escapeHtml(t('refNo'))}:</strong> ${escapeHtml(existing.refNo)} · ` : ''}${existing?.updatedAt ? `${escapeHtml(t('lastModified'))}: <strong>${escapeHtml(formatDateTime(existing.updatedAt))}</strong>` : ''}</div>` : ''}
    </form>
  `;

  const footerHtml = `
    <button type="button" class="btn btn-secondary" data-modal-close>${escapeHtml(t('cancel'))}</button>
    <button type="submit" form="project-form" class="btn btn-primary" id="save-project-btn">
      ${icon('check', 16)} ${escapeHtml(t('save'))}
    </button>
  `;

  openModal({
    title: existing ? `${t('edit')} — ${existing.houseNumber}` : t('addNewProject'),
    bodyHtml,
    footerHtml,
    size: 'lg',
    onMount: (modalEl, close) => {
      const uploader = mountAttachmentUploader(modalEl.querySelector('#project-cover-uploader'), {
        existingAttachment: existingCover,
        label: t('attachPhoto'),
        type: 'project_cover',
      });

      const form = modalEl.querySelector('#project-form');
      const saveBtn = modalEl.querySelector('#save-project-btn');
      const readCustomFields = bindCustomFieldsEditor(form);

      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(form);
        const payload = {
          id: existing?.id,
          houseNumber: fd.get('houseNumber'),
          name: fd.get('name'),
          clientName: fd.get('clientName'),
          clientPhone: fd.get('clientPhone'),
          location: fd.get('location'),
          phaseBlock: fd.get('phaseBlock'),
          startDate: fd.get('startDate'),
          expectedCompletionDate: fd.get('expectedCompletionDate'),
          actualCompletionDate: fd.get('actualCompletionDate'),
          estimatedBudget: Number(fd.get('estimatedBudget') || 0),
          description: fd.get('description'),
          status: fd.get('status'),
          notes: fd.get('notes'),
          customFields: readCustomFields(),
        };

        const check = validateProject(payload);
        if (!check.valid) {
          showToast({ type: 'error', title: 'Validation Error', message: check.errors[0] });
          return;
        }

        saveBtn.disabled = true;
        try {
          const saved = await ProjectsRepo.save(payload);
          const coverId = await uploader.persistAttachment({
            projectId: saved.id,
            linkedEntityType: 'project',
            linkedEntityId: saved.id,
            caption: `${saved.houseNumber} - ${saved.name}`,
          });
          if (coverId !== saved.coverAttachmentId) {
            await ProjectsRepo.save({ ...saved, coverAttachmentId: coverId });
          }
          close();
          showToast({
            type: 'success',
            title: existing ? 'Project updated' : 'Project created',
            message: `${saved.houseNumber} · ${saved.name}`,
          });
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

let projectFilterState = {
  query: '',
  status: 'all_active',
  sort: 'newest',
};

export function renderProjectsPage(container, ctx) {
  const { state, t, navigate, refreshData } = ctx;
  const { projects, attachments } = state;

  const filterAndRenderList = () => {
    const q = projectFilterState.query.trim().toLowerCase();
    let list = projects.filter((p) => {
      if (projectFilterState.status === 'all_active' && p.status === 'archived') return false;
      if (projectFilterState.status !== 'all' && projectFilterState.status !== 'all_active' && p.status !== projectFilterState.status) {
        return false;
      }
      if (!q) return true;
      const hay = `${p.refNo || ''} ${p.houseNumber} ${p.name} ${p.clientName} ${p.location} ${p.phaseBlock}`.toLowerCase();
      return hay.includes(q);
    });

    const enriched = list.map((p) => computeProjectFinance(p, state));
    enriched.sort((a, b) => {
      if (projectFilterState.sort === 'spend_desc') return b.totalExpenditure - a.totalExpenditure;
      if (projectFilterState.sort === 'budget_desc') return b.estimatedBudget - a.estimatedBudget;
      if (projectFilterState.sort === 'name_asc') return a.project.name.localeCompare(b.project.name);
      return (b.project.updatedAt || '').localeCompare(a.project.updatedAt || '');
    });

    const listEl = container.querySelector('#projects-grid-area');
    if (!enriched.length) {
      listEl.innerHTML = `
        <div class="empty-state">
          <div class="empty-state-icon">${icon('projects', 28)}</div>
          <h3 class="empty-state-title">${escapeHtml(t('noRecords'))}</h3>
          <p class="empty-state-desc">${escapeHtml(t('noProjectsYetDesc'))}</p>
          <button type="button" class="btn btn-primary" id="empty-add-project-btn">
            ${icon('plus', 17)} ${escapeHtml(t('addNewProject'))}
          </button>
        </div>
      `;
      listEl.querySelector('#empty-add-project-btn')?.addEventListener('click', () => {
        openProjectModal({ attachments, state, t, onSaved: refreshData });
      });
      return;
    }

    listEl.innerHTML = `<div class="projects-grid">${enriched.map((pf) => renderProjectCard(pf, { t, state })).join('')}</div>`;

    listEl.querySelectorAll('[data-open-project]').forEach((btn) => {
      btn.addEventListener('click', () => navigate('project-detail', { id: btn.dataset.openProject }));
    });

    listEl.querySelectorAll('[data-edit-project]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const proj = projects.find((p) => p.id === btn.dataset.editProject);
        if (proj) openProjectModal({ existing: proj, attachments, state, t, onSaved: refreshData });
      });
    });

    listEl.querySelectorAll('[data-archive-project]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const ok = await confirmDialog({
          title: t('archive'),
          message: 'Archive this project? It remains safely saved and can be restored anytime.',
          confirmLabel: t('archive'),
          cancelLabel: t('cancel'),
          danger: false,
        });
        if (!ok) return;
        await ProjectsRepo.archive(btn.dataset.archiveProject);
        showToast({ type: 'info', title: t('projectArchived') });
        await refreshData();
      });
    });

    listEl.querySelectorAll('[data-restore-project]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        await ProjectsRepo.restore(btn.dataset.restoreProject);
        showToast({ type: 'success', title: t('projectRestored') });
        await refreshData();
      });
    });
  };

  container.innerHTML = `
    <div class="section-stack page-enter">
      <div class="page-header">
        <div>
          <h1 class="page-header-title">${escapeHtml(t('projectManagement'))}</h1>
          <p class="page-header-desc">${escapeHtml(t('projectManagementDesc'))}</p>
        </div>
        <div class="page-header-actions">
          <button type="button" class="btn btn-primary" id="new-project-btn">
            ${icon('plus', 17)} ${escapeHtml(t('addNewProject'))}
          </button>
        </div>
      </div>

      <div class="toolbar">
        <div class="toolbar-group">
          <div class="search-box">
            ${icon('search', 16)}
            <input type="search" class="form-control" id="proj-search" placeholder="${escapeHtml(t('search'))}" value="${escapeHtml(projectFilterState.query)}" />
          </div>
          <select class="form-control filter-select" id="proj-status-filter">
            <option value="all_active" ${projectFilterState.status === 'all_active' ? 'selected' : ''}>Active & Non-Archived</option>
            <option value="all" ${projectFilterState.status === 'all' ? 'selected' : ''}>${escapeHtml(t('allStatuses'))}</option>
            ${getCustomConfig(state).projectStatuses.map((st) => `<option value="${escapeHtml(st.id)}" ${projectFilterState.status === st.id ? 'selected' : ''}>${escapeHtml(resolveConfigLabel(state, 'projectStatuses', st.id, t))}</option>`).join('')}
          </select>
          <select class="form-control filter-select" id="proj-sort">
            <option value="newest" ${projectFilterState.sort === 'newest' ? 'selected' : ''}>${escapeHtml(t('newestFirst'))}</option>
            <option value="spend_desc" ${projectFilterState.sort === 'spend_desc' ? 'selected' : ''}>Highest Spend</option>
            <option value="budget_desc" ${projectFilterState.sort === 'budget_desc' ? 'selected' : ''}>Highest Budget</option>
            <option value="name_asc" ${projectFilterState.sort === 'name_asc' ? 'selected' : ''}>Name A–Z</option>
          </select>
        </div>
      </div>

      <div id="projects-grid-area"></div>
    </div>
  `;

  container.querySelector('#new-project-btn').addEventListener('click', () => {
    openProjectModal({ attachments, state, t, onSaved: refreshData });
  });

  container.querySelector('#proj-search').addEventListener('input', (e) => {
    projectFilterState.query = e.target.value;
    filterAndRenderList();
  });

  container.querySelector('#proj-status-filter').addEventListener('change', (e) => {
    projectFilterState.status = e.target.value;
    filterAndRenderList();
  });

  container.querySelector('#proj-sort').addEventListener('change', (e) => {
    projectFilterState.sort = e.target.value;
    filterAndRenderList();
  });

  filterAndRenderList();
}
