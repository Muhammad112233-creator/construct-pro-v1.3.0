/* ==========================================================================
   CONSTRUCT PRO — Stage 10: Receipts & Construction Photographs Gallery
   ========================================================================== */

import { icon } from '../components/icons.js';
import { openModal, confirmDialog } from '../components/modal.js';
import { showToast } from '../components/toast.js';
import { openLightbox } from '../components/file-preview.js';
import { AttachmentsRepo, TrashRepo } from '../database/repositories.js';
import { optimizeImageFile } from '../utils/image-optimizer.js';
import { findPotentialDuplicates } from '../utils/validators.js';
import { escapeHtml, formatBytes, formatDate, formatDateTime } from '../utils/formatters.js';

let galleryFilter = { query: '', projectId: 'all', type: 'all' };

export function openAttachmentEditModal({ attachment, state, t, onSaved } = {}) {
  if (!attachment) return;
  const projects = state.projects || [];
  let replacement = null;

  const bodyHtml = `
    <form id="gal-edit-form" class="form-grid" novalidate>
      <div class="form-group form-span-2">
        <div class="upload-preview-row">
          <img src="${attachment.thumbnailUrl || attachment.dataUrl}" id="gal-edit-preview" alt="Preview" />
          <div style="flex:1;min-width:0;">
            <div class="fw-600 fs-sm" id="gal-edit-filename" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(attachment.fileName)}</div>
            <div class="fs-xs text-muted" id="gal-edit-size">${escapeHtml(formatBytes(attachment.optimizedSize))}</div>
          </div>
        </div>
      </div>

      <div class="form-group form-span-2">
        <label class="form-label">${escapeHtml(t('project'))}</label>
        <select name="projectId" class="form-control">
          ${projects.map((p) => `<option value="${escapeHtml(p.id)}" ${p.id === attachment.projectId ? 'selected' : ''}>${escapeHtml(p.houseNumber)} — ${escapeHtml(p.name)}</option>`).join('')}
        </select>
      </div>

      <div class="form-group">
        <label class="form-label">${escapeHtml(t('photoType'))}</label>
        <select name="type" class="form-control">
          <option value="site_photo" ${attachment.type === 'site_photo' ? 'selected' : ''}>${escapeHtml(t('typeSitePhoto'))}</option>
          <option value="receipt" ${attachment.type === 'receipt' ? 'selected' : ''}>${escapeHtml(t('typeReceipt'))}</option>
          <option value="project_cover" ${attachment.type === 'project_cover' ? 'selected' : ''}>${escapeHtml(t('typeProjectCover'))}</option>
        </select>
      </div>

      <div class="form-group">
        <label class="form-label">${escapeHtml(t('caption'))}</label>
        <input type="text" name="caption" class="form-control" value="${escapeHtml(attachment.caption || attachment.fileName || '')}" />
      </div>

      <div class="form-group form-span-2">
        <label class="form-label">${escapeHtml(t('replacePhoto'))}</label>
        <input type="file" accept="image/*" id="gal-edit-replace-input" class="form-control" />
        <span class="form-hint">Leave empty to keep current image, or pick a new file to replace and compress it locally.</span>
      </div>

      <div class="form-span-2 fs-xs text-muted">
        ${escapeHtml(t('lastModified'))}: <strong>${escapeHtml(formatDateTime(attachment.updatedAt || attachment.createdAt))}</strong>
      </div>
    </form>
  `;

  const footerHtml = `
    <button type="button" class="btn btn-secondary" data-modal-close>${escapeHtml(t('cancel'))}</button>
    <button type="submit" form="gal-edit-form" class="btn btn-primary" id="gal-edit-save-btn">${icon('check', 16)} ${escapeHtml(t('save'))}</button>
  `;

  openModal({
    title: t('editAttachment'),
    bodyHtml,
    footerHtml,
    onMount: (modalEl, close) => {
      const repInput = modalEl.querySelector('#gal-edit-replace-input');
      const prevImg = modalEl.querySelector('#gal-edit-preview');
      const fnEl = modalEl.querySelector('#gal-edit-filename');
      const szEl = modalEl.querySelector('#gal-edit-size');

      repInput.addEventListener('change', async () => {
        const f = repInput.files?.[0];
        if (!f) return;
        try {
          replacement = await optimizeImageFile(f);
          prevImg.src = replacement.thumbnailUrl || replacement.dataUrl;
          fnEl.textContent = replacement.fileName;
          szEl.textContent = `${formatBytes(replacement.originalSize)} → ${formatBytes(replacement.optimizedSize)}`;
        } catch (err) {
          showToast({ type: 'error', title: 'Image Error', message: err.message });
        }
      });

      const form = modalEl.querySelector('#gal-edit-form');
      const saveBtn = modalEl.querySelector('#gal-edit-save-btn');
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(form);
        saveBtn.disabled = true;
        try {
          await AttachmentsRepo.save({
            ...attachment,
            id: attachment.id,
            projectId: fd.get('projectId'),
            type: fd.get('type'),
            caption: fd.get('caption'),
            ...(replacement || {}),
          });
          close();
          showToast({ type: 'success', title: 'Attachment updated' });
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

function openUploadGalleryModal({ state, t, onSaved }) {
  const projects = state.projects || [];
  if (!projects.length) {
    showToast({ type: 'warning', title: 'No Project Found', message: 'Please create a construction project first.' });
    return;
  }

  const bodyHtml = `
    <form id="gal-upload-form" class="form-grid" novalidate>
      <div class="form-group form-span-2">
        <label class="form-label">${escapeHtml(t('project'))} <span class="req">*</span></label>
        <select name="projectId" class="form-control" required>
          ${projects.map((p) => `<option value="${escapeHtml(p.id)}">${escapeHtml(p.houseNumber)} — ${escapeHtml(p.name)}</option>`).join('')}
        </select>
      </div>
      <div class="form-group">
        <label class="form-label">${escapeHtml(t('photoType'))}</label>
        <select name="type" class="form-control">
          <option value="site_photo">${escapeHtml(t('typeSitePhoto'))}</option>
          <option value="receipt">${escapeHtml(t('typeReceipt'))}</option>
          <option value="project_cover">${escapeHtml(t('typeProjectCover'))}</option>
        </select>
      </div>
      <div class="form-group">
        <label class="form-label">${escapeHtml(t('caption'))}</label>
        <input type="text" name="caption" class="form-control" placeholder="e.g. Ground floor slab pouring" />
      </div>
      <div class="form-group form-span-2">
        <label class="form-label">${escapeHtml(t('attachPhoto'))} <span class="req">*</span></label>
        <input type="file" name="files" id="gal-files-input" accept="image/*" multiple class="form-control" required />
        <span class="form-hint">You can select multiple photos. Every image is compressed locally in your browser before saving.</span>
      </div>
    </form>
  `;

  const footerHtml = `
    <button type="button" class="btn btn-secondary" data-modal-close>${escapeHtml(t('cancel'))}</button>
    <button type="submit" form="gal-upload-form" class="btn btn-primary" id="gal-save-btn">${icon('upload', 16)} ${escapeHtml(t('upload'))}</button>
  `;

  openModal({
    title: t('uploadPhotos'),
    bodyHtml,
    footerHtml,
    onMount: (modalEl, close) => {
      const form = modalEl.querySelector('#gal-upload-form');
      const btn = modalEl.querySelector('#gal-save-btn');
      const fileInput = modalEl.querySelector('#gal-files-input');

      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const files = Array.from(fileInput.files || []);
        if (!files.length) {
          showToast({ type: 'error', title: 'Select Image', message: 'Please pick at least one photo.' });
          return;
        }
        const fd = new FormData(form);
        const dupMatches = [];
        for (const f of files) {
          const d = findPotentialDuplicates('attachment', {
            projectId: fd.get('projectId'),
            fileName: f.name,
            originalSize: f.size,
          }, state);
          if (d.length) dupMatches.push(`${f.name} (${d[0].label})`);
        }
        if (dupMatches.length) {
          const ok = await confirmDialog({
            title: t('duplicateWarningTitle'),
            message: `${t('duplicateWarningDesc')}\n\n${dupMatches.join('\n')}`,
            confirmLabel: t('saveAnyway'),
            cancelLabel: t('cancel'),
          });
          if (!ok) return;
        }
        btn.disabled = true;
        try {
          let totalSaved = 0;
          for (const f of files) {
            const opt = await optimizeImageFile(f);
            await AttachmentsRepo.save({
              projectId: fd.get('projectId'),
              type: fd.get('type'),
              caption: fd.get('caption') || f.name,
              ...opt,
            });
            totalSaved += 1;
          }
          close();
          showToast({ type: 'success', title: 'Photos Uploaded', message: `${totalSaved} optimized image(s) saved locally.` });
          await onSaved?.();
        } catch (err) {
          showToast({ type: 'error', title: 'Upload Failed', message: err.message });
        } finally {
          btn.disabled = false;
        }
      });
    },
  });
}

export function renderGalleryPage(container, ctx) {
  const { state, t, refreshData } = ctx;
  const projectMap = new Map(state.projects.map((p) => [p.id, p]));

  const renderGrid = () => {
    const q = galleryFilter.query.trim().toLowerCase();
    const list = state.attachments.filter((att) => {
      if (galleryFilter.projectId !== 'all' && att.projectId !== galleryFilter.projectId) return false;
      if (galleryFilter.type !== 'all' && att.type !== galleryFilter.type) return false;
      if (!q) return true;
      const proj = projectMap.get(att.projectId);
      return `${att.refNo || ''} ${att.caption} ${att.fileName} ${proj?.houseNumber || ''} ${proj?.name || ''}`.toLowerCase().includes(q);
    });

    const totalSize = list.reduce((s, a) => s + Number(a.optimizedSize || 0), 0);
    container.querySelector('#gal-summary').textContent = `${list.length} images · ${formatBytes(totalSize)}`;

    const area = container.querySelector('#gal-grid-area');
    if (!list.length) {
      area.innerHTML = `
        <div class="empty-state">
          <div class="empty-state-icon">${icon('gallery', 28)}</div>
          <h3 class="empty-state-title">${escapeHtml(t('noRecords'))}</h3>
          <p class="empty-state-desc">${escapeHtml(t('receiptsPhotosDesc'))}</p>
          <button type="button" class="btn btn-primary" id="gal-empty-upload">${icon('upload', 16)} ${escapeHtml(t('uploadPhotos'))}</button>
        </div>
      `;
      area.querySelector('#gal-empty-upload')?.addEventListener('click', () => openUploadGalleryModal({ state, t, onSaved: refreshData }));
      return;
    }

    area.innerHTML = `
      <div class="gallery-grid">
        ${list.map((att) => {
          const proj = projectMap.get(att.projectId);
          return `
            <div class="gallery-card">
              <div class="gallery-thumb" data-gal-view="${escapeHtml(att.id)}">
                <img src="${att.thumbnailUrl || att.dataUrl}" loading="lazy" alt="${escapeHtml(att.caption || att.fileName)}" />
              </div>
              <div class="gallery-body">
                <div class="fw-600 fs-sm" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(att.caption || att.fileName)}</div>
                <div class="fs-xs text-muted">${att.refNo ? `${escapeHtml(att.refNo)} · ` : ''}${escapeHtml(proj?.houseNumber || 'General')} · ${escapeHtml(formatDate(att.updatedAt || att.createdAt, ctx.lang))}</div>
                <div style="display:flex;align-items:center;justify-content:space-between;margin-top:4px;gap:6px;">
                  <span class="badge badge-neutral">${escapeHtml(formatBytes(att.optimizedSize))}</span>
                  <div style="display:flex;gap:4px;">
                    <button type="button" class="btn btn-secondary btn-icon btn-sm" data-gal-edit="${escapeHtml(att.id)}" title="${escapeHtml(t('edit'))}">${icon('edit', 13)}</button>
                    <button type="button" class="btn btn-danger-soft btn-icon btn-sm" data-gal-del="${escapeHtml(att.id)}" title="${escapeHtml(t('delete'))}">${icon('trash', 13)}</button>
                  </div>
                </div>
              </div>
            </div>
          `;
        }).join('')}
      </div>
    `;

    area.querySelectorAll('[data-gal-view]').forEach((el) => {
      el.addEventListener('click', () => {
        const att = state.attachments.find((a) => a.id === el.dataset.galView);
        if (att) openLightbox(att);
      });
    });

    area.querySelectorAll('[data-gal-edit]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const att = state.attachments.find((a) => a.id === btn.dataset.galEdit);
        if (att) openAttachmentEditModal({ attachment: att, state, t, onSaved: refreshData });
      });
    });

    area.querySelectorAll('[data-gal-del]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const att = state.attachments.find((a) => a.id === btn.dataset.galDel);
        if (!att) return;
        const ok = await confirmDialog({
          title: t('confirmDelete'),
          message: `Move attachment "${att.caption || att.fileName}" to Recently Deleted?`,
          confirmLabel: t('delete'),
          cancelLabel: t('cancel'),
        });
        if (!ok) return;
        const trashEntry = await TrashRepo.moveAttachmentToTrash(att.id);
        await refreshData();
        showToast({
          type: 'info',
          title: 'Attachment moved to Recently Deleted',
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
          <h1 class="page-header-title">${escapeHtml(t('receiptsPhotos'))}</h1>
          <p class="page-header-desc">${escapeHtml(t('receiptsPhotosDesc'))}</p>
        </div>
        <div class="page-header-actions">
          <span class="badge badge-blue" id="gal-summary">0 images</span>
          <button type="button" class="btn btn-primary" id="gal-upload-btn">${icon('upload', 16)} ${escapeHtml(t('uploadPhotos'))}</button>
        </div>
      </div>

      <div class="toolbar">
        <div class="toolbar-group">
          <div class="search-box">
            ${icon('search', 16)}
            <input type="search" class="form-control" id="gal-search" placeholder="${escapeHtml(t('search'))}" value="${escapeHtml(galleryFilter.query)}" />
          </div>
          <select class="form-control filter-select" id="gal-proj-filter">
            <option value="all">${escapeHtml(t('allProjects'))}</option>
            ${state.projects.map((p) => `<option value="${escapeHtml(p.id)}" ${galleryFilter.projectId === p.id ? 'selected' : ''}>${escapeHtml(p.houseNumber)} · ${escapeHtml(p.name)}</option>`).join('')}
          </select>
          <select class="form-control filter-select" id="gal-type-filter">
            <option value="all">${escapeHtml(t('allCategories'))}</option>
            <option value="site_photo" ${galleryFilter.type === 'site_photo' ? 'selected' : ''}>${escapeHtml(t('typeSitePhoto'))}</option>
            <option value="receipt" ${galleryFilter.type === 'receipt' ? 'selected' : ''}>${escapeHtml(t('typeReceipt'))}</option>
            <option value="project_cover" ${galleryFilter.type === 'project_cover' ? 'selected' : ''}>${escapeHtml(t('typeProjectCover'))}</option>
          </select>
        </div>
      </div>

      <div id="gal-grid-area"></div>
    </div>
  `;

  container.querySelector('#gal-upload-btn').addEventListener('click', () => openUploadGalleryModal({ state, t, onSaved: refreshData }));
  container.querySelector('#gal-search').addEventListener('input', (e) => { galleryFilter.query = e.target.value; renderGrid(); });
  container.querySelector('#gal-proj-filter').addEventListener('change', (e) => { galleryFilter.projectId = e.target.value; renderGrid(); });
  container.querySelector('#gal-type-filter').addEventListener('change', (e) => { galleryFilter.type = e.target.value; renderGrid(); });

  renderGrid();
}
