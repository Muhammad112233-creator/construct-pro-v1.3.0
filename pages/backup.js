/* ==========================================================================
   CONSTRUCT PRO — Stage 14: Backup & Safe Restore Management
   ========================================================================== */

import { icon } from '../components/icons.js';
import { openModal, confirmDialog } from '../components/modal.js';
import { showToast } from '../components/toast.js';
import { exportBackupFile, inspectBackupFile, applyBackupRestore } from '../utils/backup-service.js';
import { shareReportFile } from '../utils/share.js';
import { escapeHtml, formatBytes, formatDateTime } from '../utils/formatters.js';

export function renderBackupPage(container, ctx) {
  const { state, t, lang, refreshData } = ctx;
  const projects = state.projects || [];
  const backups = state.backups || [];

  const openRestoreModal = (inspection) => {
    const p = inspection.payload;
    const bodyHtml = `
      <div style="display:flex;flex-direction:column;gap:14px;">
        <div class="calculated-banner">
          <div>
            <div class="fw-700">${escapeHtml(inspection.fileName)}</div>
            <div class="fs-xs text-muted">
              ${escapeHtml(t('backupVersion'))}: ${escapeHtml(p.backupVersion || '1.0.0')} · ${escapeHtml(formatDateTime(p.createdAt, lang))} · ${escapeHtml(formatBytes(inspection.sizeBytes))}
            </div>
          </div>
          <span class="badge badge-blue">${escapeHtml(p.backupType === 'project' ? 'Project Backup' : 'Full Backup')}</span>
        </div>

        <div class="table-container">
          <table class="data-table">
            <thead>
              <tr><th>${escapeHtml(t('category'))}</th><th class="num">${escapeHtml(t('inFileCol'))}</th><th class="num">${escapeHtml(t('newCol'))}</th><th class="num">${escapeHtml(t('duplicatesCol'))}</th></tr>
            </thead>
            <tbody>
              ${Object.entries(inspection.diff).map(([store, d]) => `
                <tr>
                  <td class="fw-600">${escapeHtml(store)}</td>
                  <td class="num">${d.total}</td>
                  <td class="num text-success fw-700">${d.fresh}</td>
                  <td class="num text-warning">${d.duplicates}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>

        <div class="form-group">
          <label class="form-label fw-700">${escapeHtml(t('selectRestoreMode'))}</label>
          <select id="restore-mode-sel" class="form-control">
            <option value="merge_skip">${escapeHtml(t('mergeSkipDuplicates'))}</option>
            <option value="merge_update">${escapeHtml(t('mergeUpdateMatching'))}</option>
            ${p.backupType === 'full' ? `<option value="replace_all">${escapeHtml(t('replaceAllData'))}</option>` : ''}
          </select>
        </div>

        ${
          inspection.conflictingProjects?.length
            ? `
          <div class="system-banner warning">
            <span><strong>Existing Project Conflict Detected (${inspection.conflictingProjects.length}):</strong> ${escapeHtml(inspection.conflictingProjects.map((c) => `${c.houseNumber} (${c.name})`).join(', '))}. "Skip Duplicates" protects your existing projects; "Merge & Update" or "Full Replace" requires explicit confirmation before overwriting.</span>
          </div>
        `
            : ''
        }

        <div id="restore-replace-warn" class="system-banner warning" style="display:none;">
          <span>Warning: Full Replace will erase all existing projects, bills, workers, and photos on this device before loading this backup.</span>
        </div>
      </div>
    `;

    const footerHtml = `
      <button type="button" class="btn btn-secondary" data-modal-close>${escapeHtml(t('cancel'))}</button>
      <button type="button" class="btn btn-primary" id="apply-restore-btn">${icon('restore', 16)} ${escapeHtml(t('restore'))}</button>
    `;

    openModal({
      title: t('restorePreviewTitle'),
      bodyHtml,
      footerHtml,
      size: 'lg',
      onMount: (modalEl, close) => {
        const modeSel = modalEl.querySelector('#restore-mode-sel');
        const warnBox = modalEl.querySelector('#restore-replace-warn');
        const applyBtn = modalEl.querySelector('#apply-restore-btn');

        modeSel.addEventListener('change', () => {
          warnBox.style.display = modeSel.value === 'replace_all' ? 'flex' : 'none';
          applyBtn.className = modeSel.value === 'replace_all' ? 'btn btn-danger' : 'btn btn-primary';
        });

        applyBtn.addEventListener('click', async () => {
          const mode = modeSel.value;
          if (mode === 'replace_all') {
            const ok = await confirmDialog({
              title: 'Confirm Full Replace Restore',
              message: `This will permanently overwrite ALL ${inspection.existingProjectsCount || 0} existing project(s) and current device data with the backup file. Proceed?`,
              confirmLabel: 'Overwrite & Restore',
              cancelLabel: t('cancel'),
              requireText: 'RESTORE',
            });
            if (!ok) return;
          } else if (mode === 'merge_update' && (inspection.totalDuplicates > 0 || (inspection.conflictingProjects?.length || 0) > 0)) {
            const conflictList = (inspection.conflictingProjects || []).map((c) => c.houseNumber).join(', ');
            const ok = await confirmDialog({
              title: 'Confirm Overwrite of Existing Records',
              message: `${inspection.totalDuplicates} matching record(s)${conflictList ? ` (including project(s): ${conflictList})` : ''} will be overwritten with values from the backup file. Continue?`,
              confirmLabel: t('yesContinue'),
              cancelLabel: t('cancel'),
              danger: true,
            });
            if (!ok) return;
          }

          applyBtn.disabled = true;
          try {
            const stats = await applyBackupRestore(inspection, mode);
            close();
            showToast({
              type: 'success',
              title: 'Backup Restored',
              message: `Added ${stats.inserted}, Updated ${stats.updated}, Skipped ${stats.skipped}`,
            });
            await refreshData();
          } catch (err) {
            showToast({ type: 'error', title: 'Restore Failed', message: err.message });
          } finally {
            applyBtn.disabled = false;
          }
        });
      },
    });
  };

  container.innerHTML = `
    <div class="section-stack page-enter">
      <div class="page-header">
        <div>
          <h1 class="page-header-title">${escapeHtml(t('backupTitle'))}</h1>
          <p class="page-header-desc">${escapeHtml(t('backupDesc'))}</p>
        </div>
        <div class="page-header-actions">
          <button type="button" class="btn btn-secondary" id="bak-open-import">${icon('upload', 15)} ${escapeHtml(t('importData'))}</button>
        </div>
      </div>

      <div class="grid-2-col">
        <!-- Export Full or Project Backup -->
        <div class="card">
          <div class="card-header">
            <h2 class="card-title">${icon('download', 18)} ${escapeHtml(t('createLocalBackup'))}</h2>
          </div>
          <div class="card-body" style="display:flex;flex-direction:column;gap:16px;">
            <p class="fs-sm text-secondary">${escapeHtml(t('backupIncludesNote'))}</p>
            <div style="display:flex;flex-wrap:wrap;gap:10px;">
              <button type="button" class="btn btn-primary" id="bak-export-full">${icon('download', 16)} ${escapeHtml(t('exportFullBackup'))}</button>
              <button type="button" class="btn btn-whatsapp" id="bak-share-full">${icon('share', 16)} ${escapeHtml(t('shareBackup'))}</button>
            </div>

            <div style="padding-top:14px;border-top:1px solid var(--border-color);display:flex;flex-direction:column;gap:10px;">
              <label class="form-label">${escapeHtml(t('exportProjectBackup'))}</label>
              <div style="display:flex;gap:8px;flex-wrap:wrap;">
                <select class="form-control" id="bak-proj-sel" style="flex:1;min-width:180px;">
                  ${
                    projects.length
                      ? projects.map((p) => `<option value="${escapeHtml(p.id)}">${escapeHtml(p.houseNumber)} — ${escapeHtml(p.name)}</option>`).join('')
                      : `<option value="">${escapeHtml(t('noRecords'))}</option>`
                  }
                </select>
                <button type="button" class="btn btn-teal" id="bak-export-proj" ${projects.length ? '' : 'disabled'}>${icon('download', 16)} ${escapeHtml(t('download'))}</button>
              </div>
            </div>
          </div>
        </div>

        <!-- Import & Restore -->
        <div class="card">
          <div class="card-header">
            <h2 class="card-title">${icon('upload', 18)} ${escapeHtml(t('importBackup'))}</h2>
          </div>
          <div class="card-body" style="display:flex;flex-direction:column;gap:14px;">
            <p class="fs-sm text-secondary">${escapeHtml(t('backupDesc'))}</p>
            <label class="upload-box" for="bak-import-input">
              <input type="file" accept=".json,application/json" id="bak-import-input" class="sr-only" />
              <span style="color:var(--blue-600);">${icon('upload', 26)}</span>
              <span class="fw-600 fs-sm">${escapeHtml(t('selectJsonPrompt'))}</span>
              <span class="fs-xs text-muted">${escapeHtml(t('safeValidationNote'))}</span>
            </label>
          </div>
        </div>
      </div>

      <!-- Backup Log -->
      <div class="card">
        <div class="card-header">
          <h2 class="card-title">${icon('backup', 18)} ${escapeHtml(t('backupHistory'))}</h2>
        </div>
        <div class="card-body">
          ${
            backups.length
              ? `
            <div class="table-container" style="border:none;">
              <table class="data-table">
                <thead>
                  <tr>
                    <th>${escapeHtml(t('date'))}</th>
                    <th>${escapeHtml(t('backupTypeCol'))}</th>
                    <th>${escapeHtml(t('fileCol'))}</th>
                    <th class="num">${escapeHtml(t('backupSize'))}</th>
                    <th>${escapeHtml(t('detailsCol'))}</th>
                  </tr>
                </thead>
                <tbody>
                  ${backups.slice(0, 20).map((b) => `
                    <tr>
                      <td>${escapeHtml(formatDateTime(b.createdAt, lang))}</td>
                      <td><span class="badge ${b.backupType.startsWith('restore') ? 'badge-teal' : 'badge-blue'}">${escapeHtml(b.backupType)}</span></td>
                      <td>${escapeHtml(b.fileName || '—')}</td>
                      <td class="num">${escapeHtml(formatBytes(b.sizeBytes || 0))}</td>
                      <td class="fs-xs text-muted">${escapeHtml(b.projectName || t('allProjects'))} (${b.counts?.projects ?? 0} proj, ${b.counts?.attachments ?? 0} photos)</td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          `
              : `<p class="text-muted fs-sm">${escapeHtml(t('noRecords'))}</p>`
          }
        </div>
      </div>
    </div>
  `;

  container.querySelector('#bak-export-full').addEventListener('click', async () => {
    try {
      const res = await exportBackupFile({ download: true });
      showToast({ type: 'success', title: 'Full Backup Exported', message: `${res.fileName} (${formatBytes(res.sizeBytes)})` });
      await refreshData();
    } catch (err) {
      showToast({ type: 'error', title: 'Backup Failed', message: err.message });
    }
  });

  container.querySelector('#bak-share-full').addEventListener('click', async () => {
    try {
      const res = await exportBackupFile({ download: false });
      const shareRes = await shareReportFile({
        blob: res.blob,
        filename: res.fileName,
        mimeType: 'application/json',
        title: 'CONSTRUCT PRO Full Backup',
        summaryText: `CONSTRUCT PRO Backup (${formatBytes(res.sizeBytes)}) created on ${formatDateTime(new Date().toISOString())}`,
      });
      if (!shareRes.shared && !shareRes.cancelled) {
        showToast({
          type: 'info',
          title: 'Backup File Saved',
          message: `${res.fileName} downloaded — send it manually via WhatsApp or USB.`,
        });
      }
      await refreshData();
    } catch (err) {
      showToast({ type: 'error', title: 'Share Failed', message: err.message });
    }
  });

  container.querySelector('#bak-export-proj').addEventListener('click', async () => {
    const pid = container.querySelector('#bak-proj-sel').value;
    if (!pid) return;
    try {
      const res = await exportBackupFile({ projectId: pid, download: true });
      showToast({ type: 'success', title: 'Project Backup Exported', message: `${res.fileName} (${formatBytes(res.sizeBytes)})` });
      await refreshData();
    } catch (err) {
      showToast({ type: 'error', title: 'Backup Failed', message: err.message });
    }
  });

  container.querySelector('#bak-open-import')?.addEventListener('click', () => ctx.navigate('settings'));

  container.querySelector('#bak-import-input').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const inspection = await inspectBackupFile(file);
      openRestoreModal(inspection);
    } catch (err) {
      showToast({ type: 'error', title: 'Invalid Backup File', message: err.message });
    }
  });
}
