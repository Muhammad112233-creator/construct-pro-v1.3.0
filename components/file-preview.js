/* ==========================================================================
   CONSTRUCT PRO — Image Lightbox Viewer & Optimized Receipt Uploader
   Supports uploading, replacing, and removing attachments cleanly.
   ========================================================================== */

import { icon } from './icons.js';
import { escapeHtml, formatBytes, formatDateTime } from '../utils/formatters.js';
import { optimizeImageFile } from '../utils/image-optimizer.js';
import { AttachmentsRepo } from '../database/repositories.js';
import { showToast } from './toast.js';

export function openLightbox(attachment) {
  if (!attachment?.dataUrl) return;
  const lb = document.createElement('div');
  lb.className = 'lightbox';
  lb.innerHTML = `
    <img src="${attachment.dataUrl}" alt="${escapeHtml(attachment.caption || attachment.fileName)}" class="lightbox-img" />
    <div class="lightbox-bar">
      <div>
        <div class="fw-700">${escapeHtml(attachment.caption || attachment.fileName || 'Attachment')}</div>
        <div class="fs-xs" style="color:#CBD5E1;">
          ${attachment.width || '?'}×${attachment.height || '?'} · ${formatBytes(attachment.optimizedSize || 0)}
          ${attachment.updatedAt || attachment.createdAt ? ` · ${escapeHtml(formatDateTime(attachment.updatedAt || attachment.createdAt))}` : ''}
        </div>
      </div>
      <div style="display:flex;gap:8px;">
        <a href="${attachment.dataUrl}" download="${escapeHtml(attachment.fileName || 'construct-pro-photo.jpg')}" class="btn btn-secondary btn-sm">
          ${icon('download', 15)} Download
        </a>
        <button type="button" class="btn btn-primary btn-sm" id="lb-close-btn">
          ${icon('x', 15)} Close
        </button>
      </div>
    </div>
  `;

  const close = () => {
    document.removeEventListener('keydown', onKey);
    lb.remove();
  };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey);
  lb.addEventListener('click', (e) => { if (e.target === lb) close(); });
  lb.querySelector('#lb-close-btn').addEventListener('click', close);
  document.body.appendChild(lb);
}

/**
 * Mounts an image uploader widget inside containerEl with Replace & Remove controls.
 */
export function mountAttachmentUploader(containerEl, { existingAttachment = null, label = 'Attach Receipt Photo', type = 'receipt' } = {}) {
  const currentAtt = existingAttachment;
  let pendingOptimized = null;
  let removedExisting = false;

  const render = () => {
    const previewUrl = pendingOptimized?.thumbnailUrl || (!removedExisting && currentAtt?.thumbnailUrl) || null;
    const title = pendingOptimized?.fileName || (!removedExisting && currentAtt?.fileName) || '';
    const sizeText = pendingOptimized
      ? `${formatBytes(pendingOptimized.originalSize)} → ${formatBytes(pendingOptimized.optimizedSize)} (Ready to replace)`
      : (!removedExisting && currentAtt
        ? `${formatBytes(currentAtt.optimizedSize)}${currentAtt.updatedAt ? ` · Updated ${formatDateTime(currentAtt.updatedAt)}` : ''}`
        : '');

    containerEl.innerHTML = `
      <div class="form-group">
        <label class="form-label">${escapeHtml(label)}</label>
        ${
          previewUrl
            ? `
          <div class="upload-preview-row">
            <img src="${previewUrl}" alt="Preview" />
            <div style="flex:1;min-width:0;">
              <div class="fw-600 fs-sm" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(title)}</div>
              <div class="fs-xs text-muted">${escapeHtml(sizeText)}</div>
            </div>
            <label class="btn btn-secondary btn-sm" style="cursor:pointer;">
              <input type="file" accept="image/*" class="sr-only" id="att-file-input" />
              ${icon('upload', 14)} Replace
            </label>
            <button type="button" class="btn btn-danger-soft btn-sm" id="att-remove-btn">${icon('trash', 14)} Remove</button>
          </div>
        `
            : `
          <label class="upload-box">
            <input type="file" accept="image/*" class="sr-only" id="att-file-input" />
            <span style="color:var(--blue-600);">${icon('camera', 24)}</span>
            <span class="fs-sm fw-600">${escapeHtml(label)}</span>
            <span class="fs-xs text-muted">Auto-compressed locally before saving to IndexedDB</span>
          </label>
        `
        }
      </div>
    `;

    const fileInput = containerEl.querySelector('#att-file-input');
    if (fileInput) {
      fileInput.addEventListener('change', async () => {
        const file = fileInput.files?.[0];
        if (!file) return;
        try {
          const opt = await optimizeImageFile(file);
          pendingOptimized = opt;
          removedExisting = false;
          render();
          showToast({
            type: 'success',
            title: currentAtt ? 'Replacement photo ready' : 'Photo optimized',
            message: `${formatBytes(opt.originalSize)} → ${formatBytes(opt.optimizedSize)}`,
            duration: 2400,
          });
        } catch (err) {
          showToast({ type: 'error', title: 'Image Error', message: err.message });
        }
      });
    }

    const removeBtn = containerEl.querySelector('#att-remove-btn');
    if (removeBtn) {
      removeBtn.addEventListener('click', () => {
        pendingOptimized = null;
        removedExisting = true;
        render();
      });
    }
  };

  render();

  return {
    async persistAttachment({ projectId, linkedEntityType, linkedEntityId, caption }) {
      if (pendingOptimized) {
        if (currentAtt?.id) {
          // Update existing attachment record in-place (preserves ID & references, records updatedAt)
          const updated = await AttachmentsRepo.save({
            ...currentAtt,
            id: currentAtt.id,
            projectId,
            type: currentAtt.type || type,
            linkedEntityType,
            linkedEntityId,
            caption: caption || currentAtt.caption || pendingOptimized.fileName,
            ...pendingOptimized,
            createdAt: currentAtt.createdAt,
          });
          return updated.id;
        }
        const saved = await AttachmentsRepo.save({
          projectId,
          type,
          linkedEntityType,
          linkedEntityId,
          caption: caption || pendingOptimized.fileName,
          ...pendingOptimized,
        });
        return saved.id;
      }
      if (removedExisting) {
        if (currentAtt?.id) {
          await AttachmentsRepo.delete(currentAtt.id).catch(() => {});
        }
        return null;
      }
      return currentAtt?.id || null;
    },
  };
}

/**
 * Mounts a multi-document image uploader inside containerEl for receipts, challans & approval docs.
 */
export function mountMultiAttachmentUploader(
  containerEl,
  { existingAttachments = [], label = 'Attach Supporting Documents', type = 'fee_document' } = {}
) {
  let keptExisting = [...(existingAttachments || [])].filter(Boolean);
  let removedIds = [];
  let pendingNew = [];

  const render = () => {
    containerEl.innerHTML = `
      <div class="form-group">
        <label class="form-label">${escapeHtml(label)}</label>
        <div style="display:flex;flex-direction:column;gap:8px;">
          ${keptExisting
            .map(
              (att, idx) => `
            <div class="upload-preview-row">
              <img src="${att.thumbnailUrl || att.dataUrl}" alt="${escapeHtml(att.fileName || 'Document')}" data-multi-preview-idx="${idx}" style="cursor:pointer;" />
              <div style="flex:1;min-width:0;">
                <div class="fw-600 fs-sm" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(att.caption || att.fileName || 'Document')}</div>
                <div class="fs-xs text-muted">${escapeHtml(formatBytes(att.optimizedSize || 0))}${att.createdAt ? ` · ${escapeHtml(formatDateTime(att.createdAt))}` : ''}</div>
              </div>
              <button type="button" class="btn btn-secondary btn-sm" data-multi-view-id="${escapeHtml(att.id)}">${icon('eye', 14)}</button>
              <button type="button" class="btn btn-danger-soft btn-sm" data-multi-rm-existing="${escapeHtml(att.id)}">${icon('trash', 14)}</button>
            </div>
          `
            )
            .join('')}
          ${pendingNew
            .map(
              (opt, idx) => `
            <div class="upload-preview-row">
              <img src="${opt.thumbnailUrl || opt.dataUrl}" alt="${escapeHtml(opt.fileName)}" />
              <div style="flex:1;min-width:0;">
                <div class="fw-600 fs-sm" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(opt.fileName)}</div>
                <div class="fs-xs text-muted">${escapeHtml(formatBytes(opt.originalSize))} → ${escapeHtml(formatBytes(opt.optimizedSize))} (Ready to save)</div>
              </div>
              <button type="button" class="btn btn-danger-soft btn-sm" data-multi-rm-new="${idx}">${icon('x', 14)}</button>
            </div>
          `
            )
            .join('')}
          <label class="upload-box" style="cursor:pointer;">
            <input type="file" accept="image/*" multiple class="sr-only" id="multi-att-file-input" />
            <span style="color:var(--blue-600);">${icon('camera', 22)}</span>
            <span class="fs-sm fw-600">${escapeHtml(label)}</span>
            <span class="fs-xs text-muted">Select 1 or more receipt / challan / approval photos (auto-compressed locally)</span>
          </label>
        </div>
      </div>
    `;

    containerEl.querySelector('#multi-att-file-input')?.addEventListener('change', async (e) => {
      const files = Array.from(e.target.files || []);
      if (!files.length) return;
      let added = 0;
      for (const file of files) {
        try {
          const opt = await optimizeImageFile(file);
          pendingNew.push(opt);
          added += 1;
        } catch (err) {
          showToast({ type: 'error', title: 'Image Error', message: err.message });
        }
      }
      if (added > 0) {
        render();
        showToast({ type: 'success', title: `${added} document(s) ready`, message: 'Optimized locally for IndexedDB.' });
      }
    });

    containerEl.querySelectorAll('[data-multi-view-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const found = keptExisting.find((a) => a.id === btn.dataset.multiViewId);
        if (found) openLightbox(found);
      });
    });

    containerEl.querySelectorAll('[data-multi-rm-existing]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.multiRmExisting;
        removedIds.push(id);
        keptExisting = keptExisting.filter((a) => a.id !== id);
        render();
      });
    });

    containerEl.querySelectorAll('[data-multi-rm-new]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.multiRmNew);
        pendingNew.splice(idx, 1);
        render();
      });
    });
  };

  render();

  return {
    async persistAttachments({ projectId, linkedEntityType, linkedEntityId, captionPrefix = 'Fee Doc' }) {
      for (const id of removedIds) {
        await AttachmentsRepo.delete(id).catch(() => {});
      }
      const savedIds = [];
      for (const att of keptExisting) {
        if (att.projectId !== projectId) {
          await AttachmentsRepo.save({ ...att, projectId, linkedEntityType, linkedEntityId }).catch(() => {});
        }
        savedIds.push(att.id);
      }
      for (const opt of pendingNew) {
        const saved = await AttachmentsRepo.save({
          projectId,
          type,
          linkedEntityType,
          linkedEntityId,
          caption: `${captionPrefix}: ${opt.fileName}`,
          ...opt,
        });
        savedIds.push(saved.id);
      }
      return savedIds;
    },
  };
}

