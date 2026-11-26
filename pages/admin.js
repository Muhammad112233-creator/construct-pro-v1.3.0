/* ==========================================================================
   CONSTRUCT PRO — Stage 13 & 15: Local Admin Dashboard, Storage Manager & PWA
   ========================================================================== */

import { icon } from '../components/icons.js';
import { openModal, confirmDialog } from '../components/modal.js';
import { showToast } from '../components/toast.js';
import {
  ProjectsRepo,
  SettingsRepo,
  TrashRepo,
} from '../database/repositories.js';
import { clearAllStores } from '../database/db.js';
import { DEFAULT_SETTINGS } from '../database/schema.js';
import {
  analyzeStorage,
  requestPersistentStorage,
  findOrphanAttachments,
  deleteOrphanAttachments,
} from '../utils/storage-manager.js';
import { exportBackupFile } from '../utils/backup-service.js';
import { canPromptInstall, promptPwaInstall, isAppInstalled } from '../utils/pwa.js';
import { validatePin } from '../utils/validators.js';
import { escapeHtml, formatBytes, formatDate, formatPKR } from '../utils/formatters.js';

let adminSessionUnlocked = false;

async function hashPin(pin) {
  const raw = `CONSTRUCT_PRO_LOCAL_PIN::${String(pin).trim()}`;
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const buf = new TextEncoder().encode(raw);
    const digest = await crypto.subtle.digest('SHA-256', buf);
    return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  let h = 2166136261;
  for (let i = 0; i < raw.length; i++) {
    h ^= raw.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `fnv_${(h >>> 0).toString(16)}`;
}

function openSelectiveCleanupModal(project, { state, t, refreshData }) {
  const photos = state.attachments.filter((a) => a.projectId === project.id);
  const mats = state.materials.filter((m) => m.projectId === project.id);
  const pays = state.payments.filter((p) => p.projectId === project.id);
  const exps = state.expenses.filter((e) => e.projectId === project.id);

  const items = [
    ...photos.map((a) => ({ kind: 'attachment', id: a.id, label: `[Photo] ${a.caption || a.fileName}`, meta: formatBytes(a.optimizedSize || 0) })),
    ...mats.map((m) => ({ kind: 'material', id: m.id, label: `[Material] ${m.name} (${formatDate(m.purchaseDate)})`, meta: formatPKR(m.totalPrice) })),
    ...pays.map((p) => ({ kind: 'payment', id: p.id, label: `[Labour Payment] ${p.description || p.paymentType} (${formatDate(p.paymentDate)})`, meta: formatPKR(p.amount) })),
    ...exps.map((e) => ({ kind: 'expense', id: e.id, label: `[Daily Expense] ${e.description} (${formatDate(e.date)})`, meta: formatPKR(e.amount) })),
  ];

  const bodyHtml = items.length
    ? `
      <div style="display:flex;flex-direction:column;gap:12px;">
        <p class="fs-sm text-secondary">Select specific photographs or transaction records inside <strong>${escapeHtml(project.houseNumber)}</strong> to delete safely:</p>
        <div style="max-height:360px;overflow-y:auto;border:1px solid var(--border-color);border-radius:10px;">
          ${items.map((it) => `
            <label style="display:flex;align-items:center;justify-content:space-between;gap:12px;padding:10px 12px;border-bottom:1px solid var(--border-color);cursor:pointer;">
              <span style="display:flex;align-items:center;gap:10px;min-width:0;">
                <input type="checkbox" class="sel-del-cb" data-kind="${escapeHtml(it.kind)}" value="${escapeHtml(it.id)}" />
                <span class="fs-sm" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(it.label)}</span>
              </span>
              <span class="fs-xs fw-700 num text-muted">${escapeHtml(it.meta)}</span>
            </label>
          `).join('')}
        </div>
      </div>
    `
    : `<p class="fs-sm text-muted">${escapeHtml(t('noRecords'))}</p>`;

  const footerHtml = `
    <button type="button" class="btn btn-secondary" data-modal-close>${escapeHtml(t('cancel'))}</button>
    ${items.length ? `<button type="button" class="btn btn-danger" id="sel-del-submit">${icon('trash', 15)} ${escapeHtml(t('deleteSelected'))}</button>` : ''}
  `;

  openModal({
    title: `${t('manageProjectRecords')} — ${project.houseNumber}`,
    bodyHtml,
    footerHtml,
    size: 'lg',
    onMount: (modalEl, close) => {
      modalEl.querySelector('#sel-del-submit')?.addEventListener('click', async () => {
        const checked = Array.from(modalEl.querySelectorAll('.sel-del-cb:checked'));
        if (!checked.length) {
          showToast({ type: 'info', title: 'Nothing Selected', message: 'Select at least one record or photo.' });
          return;
        }
        const ok = await confirmDialog({
          title: t('confirmDelete'),
          message: `Permanently delete ${checked.length} selected item(s) from ${project.houseNumber}?`,
          confirmLabel: t('delete'),
          cancelLabel: t('cancel'),
        });
        if (!ok) return;

        for (const cb of checked) {
          const id = cb.value;
          const kind = cb.dataset.kind;
          if (kind === 'attachment') await TrashRepo.moveAttachmentToTrash(id);
          else if (kind === 'material') await TrashRepo.moveMaterialToTrash(id);
          else if (kind === 'payment') await TrashRepo.movePaymentToTrash(id);
          else if (kind === 'expense') await TrashRepo.moveExpenseToTrash(id);
        }
        close();
        showToast({ type: 'success', title: 'Moved to Recently Deleted', message: `${checked.length} item(s) moved cleanly.` });
        await refreshData();
      });
    },
  });
}

export async function renderAdminPage(container, ctx) {
  const { state, t, refreshData, setTheme, setLanguage, navigate } = ctx;
  const settings = state.settings || DEFAULT_SETTINGS;
  const hasPin = Boolean(settings.adminPinHash);

  if (!adminSessionUnlocked) {
    container.innerHTML = `
      <div class="page-enter">
        <div class="admin-lock-wrap">
          <div style="width:68px;height:68px;margin:0 auto 14px;padding:10px;border-radius:18px;background:var(--bg-surface-muted);border:1px solid var(--border-color);">
            <img src="./assets/logo/logo-mark.png" alt="CONSTRUCT PRO" style="width:100%;height:100%;" />
          </div>
          <h1 style="font-size:1.25rem;font-weight:800;margin-bottom:6px;">
            ${escapeHtml(hasPin ? t('enterPin') : t('createPinTitle'))}
          </h1>
          <p class="fs-sm text-muted" style="margin-bottom:18px;">
            ${escapeHtml(hasPin ? t('adminDesc') : t('createPinDesc'))}
          </p>

          <form id="admin-pin-form" style="display:flex;flex-direction:column;gap:12px;">
            <input
              type="password"
              inputmode="numeric"
              maxlength="6"
              id="admin-pin-input"
              class="form-control pin-input-box"
              placeholder="••••"
              required
            />
            ${
              !hasPin
                ? `<input type="password" inputmode="numeric" maxlength="6" id="admin-pin-confirm" class="form-control pin-input-box" placeholder="Confirm PIN" required />`
                : ''
            }
            <button type="submit" class="btn btn-primary btn-lg" style="width:100%;">
              ${icon(hasPin ? 'unlock' : 'lock', 17)} ${escapeHtml(hasPin ? t('unlockAdmin') : t('save'))}
            </button>
          </form>

          <div class="system-banner info" style="margin-top:18px;text-align:start;font-size:0.78rem;">
            <span>${escapeHtml(t('adminSecurityNotice'))}</span>
          </div>
        </div>
      </div>
    `;

    container.querySelector('#admin-pin-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const pinVal = container.querySelector('#admin-pin-input').value.trim();
      if (!validatePin(pinVal)) {
        showToast({ type: 'error', title: 'Invalid PIN', message: 'Enter 4 to 6 numeric digits.' });
        return;
      }

      if (!hasPin) {
        const confirmVal = container.querySelector('#admin-pin-confirm').value.trim();
        if (pinVal !== confirmVal) {
          showToast({ type: 'error', title: 'PIN Mismatch', message: 'PIN entries do not match.' });
          return;
        }
        const hashed = await hashPin(pinVal);
        await SettingsRepo.set('adminPinHash', hashed);
        adminSessionUnlocked = true;
        showToast({ type: 'success', title: 'Local Admin PIN Saved' });
        await refreshData();
      } else {
        const hashed = await hashPin(pinVal);
        if (hashed !== settings.adminPinHash) {
          showToast({ type: 'error', title: 'Incorrect PIN', message: 'Please enter the correct local Admin PIN.' });
          return;
        }
        adminSessionUnlocked = true;
        renderAdminPage(container, ctx);
      }
    });
    return;
  }

  container.innerHTML = `<div class="loading-state"><div class="spinner"></div><span>${escapeHtml(t('loading'))}</span></div>`;
  const storage = await analyzeStorage(state);
  const orphans = findOrphanAttachments(state);
  const completedProjects = state.projects.filter((p) => p.status === 'completed');

  const browserPct = storage.browserEstimate.usagePct ?? 0;
  const meterClass = browserPct >= storage.threshold ? 'danger' : browserPct >= 55 ? 'warn' : '';

  container.innerHTML = `
    <div class="section-stack page-enter">
      <div class="page-header">
        <div>
          <h1 class="page-header-title">${escapeHtml(t('adminTitle'))}</h1>
          <p class="page-header-desc">${escapeHtml(t('adminDesc'))}</p>
        </div>
        <div class="page-header-actions">
          <button type="button" class="btn btn-secondary btn-sm" id="adm-lock-btn">${icon('lock', 15)} ${escapeHtml(t('lockAdmin'))}</button>
        </div>
      </div>

      <div class="system-banner info">
        <div class="system-banner-content">
          ${icon('admin', 18)}
          <span>${escapeHtml(t('adminSecurityNotice'))}</span>
        </div>
      </div>

      ${
        storage.isNearBrowserQuota
          ? `<div class="system-banner warning"><div class="system-banner-content">${icon('alert', 18)}<strong>${escapeHtml(t('storageWarningText'))}</strong></div><button type="button" class="btn btn-primary btn-sm" id="adm-warn-backup">${escapeHtml(t('exportFullBackup'))}</button></div>`
          : ''
      }

      <!-- Storage Overview KPIs -->
      <div class="kpi-grid">
        <div class="kpi-card tone-navy">
          <div class="kpi-label">${escapeHtml(t('appDbFootprint'))}</div>
          <div class="kpi-value num">${escapeHtml(formatBytes(storage.appDbBytes))}</div>
          <div class="kpi-meta">${escapeHtml(t('recordsCol'))}: ${escapeHtml(formatBytes(storage.databaseRecordsBytes))} · ${escapeHtml(t('photosCol'))}: ${escapeHtml(formatBytes(storage.attachmentBytes))}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">${escapeHtml(t('browserStorageUsed'))}</div>
          <div class="kpi-value num">${storage.browserEstimate.supported ? escapeHtml(formatBytes(storage.browserEstimate.usage || 0)) : 'N/A'}</div>
          <div class="kpi-meta">${storage.browserEstimate.usagePct !== null ? `${storage.browserEstimate.usagePct}%` : '—'}</div>
        </div>
        <div class="kpi-card tone-teal">
          <div class="kpi-label">${escapeHtml(t('browserQuota'))}</div>
          <div class="kpi-value num">${storage.browserEstimate.quota ? escapeHtml(formatBytes(storage.browserEstimate.quota)) : '—'}</div>
          <div class="kpi-meta">${escapeHtml(storage.browserEstimate.persisted ? t('persistentProtected') : t('standardEviction'))}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">${escapeHtml(t('projects'))}</div>
          <div class="kpi-value num">${state.projects.length} / ${settings.projectCapacityTarget || 15}</div>
          <div class="kpi-meta">${escapeHtml(t('advisoryCapacity'))}</div>
        </div>
      </div>

      <!-- Storage Manager Controls & Preferences -->
      <div class="grid-2-col">
        <div class="card">
          <div class="card-header">
            <h2 class="card-title">${icon('hardDrive', 18)} ${escapeHtml(t('storageManager'))}</h2>
          </div>
          <div class="card-body" style="display:flex;flex-direction:column;gap:14px;">
            <div>
              <div style="display:flex;justify-content:space-between;font-size:0.82rem;margin-bottom:6px;">
                <span>${escapeHtml(t('quotaUtilization'))}</span>
                <strong class="num">${storage.browserEstimate.usagePct !== null ? `${storage.browserEstimate.usagePct}%` : '—'} (${storage.threshold}%)</strong>
              </div>
              <div class="storage-meter-bar">
                <div class="storage-meter-fill ${meterClass}" style="width:${Math.min(100, Math.max(2, browserPct))}%;"></div>
              </div>
            </div>

            <form id="adm-storage-settings-form" class="form-grid">
              <div class="form-group">
                <label class="form-label">${escapeHtml(t('warningThreshold'))}</label>
                <select name="storageWarningThreshold" class="form-control">
                  ${[70, 80, 90, 95].map((pct) => `<option value="${pct}" ${Number(settings.storageWarningThreshold) === pct ? 'selected' : ''}>${pct}%</option>`).join('')}
                </select>
              </div>
              <div class="form-group">
                <label class="form-label">${escapeHtml(t('perProjectTarget'))}</label>
                <input type="number" name="perProjectTargetMB" class="form-control" min="5" max="500" value="${Number(settings.perProjectTargetMB || 25)}" />
              </div>
              <div class="form-group">
                <label class="form-label">${escapeHtml(t('projectCapacityTarget'))}</label>
                <input type="number" name="projectCapacityTarget" class="form-control" min="5" max="100" value="${Number(settings.projectCapacityTarget || 15)}" />
              </div>
              <div class="form-group">
                <label class="form-label">${escapeHtml(t('backupReminderDays'))}</label>
                <input type="number" name="backupReminderDays" class="form-control" min="1" max="90" value="${Number(settings.backupReminderDays || 7)}" />
              </div>
              <div class="form-span-2" style="display:flex;flex-wrap:wrap;gap:10px;">
                <button type="submit" class="btn btn-primary btn-sm">${icon('check', 15)} ${escapeHtml(t('save'))}</button>
                <button type="button" class="btn btn-secondary btn-sm" id="adm-persist-btn">${icon('admin', 15)} ${escapeHtml(t('requestPersist'))}</button>
              </div>
            </form>
            <p class="fs-xs text-muted">${escapeHtml(t('storageDisclaimer'))}</p>
          </div>
        </div>

        <!-- Preferences & Change Admin PIN -->
        <div class="card">
          <div class="card-header">
            <h2 class="card-title">${icon('lock', 18)} ${escapeHtml(t('preferencesAndPin'))}</h2>
          </div>
          <div class="card-body" style="display:flex;flex-direction:column;gap:16px;">
            <div style="display:flex;flex-wrap:wrap;gap:10px;">
              <button type="button" class="btn btn-secondary btn-sm" id="adm-toggle-theme">
                ${icon(ctx.theme === 'dark' ? 'sun' : 'moon', 15)} ${escapeHtml(ctx.theme === 'dark' ? t('lightMode') : t('darkMode'))}
              </button>
              <button type="button" class="btn btn-secondary btn-sm" id="adm-toggle-lang">
                ${icon('globe', 15)} ${escapeHtml(ctx.lang === 'en' ? 'اردو (RTL)' : 'English (LTR)')}
              </button>
            </div>

            <form id="adm-change-pin-form" class="form-grid" style="padding-top:12px;border-top:1px solid var(--border-color);">
              <div class="form-group form-span-2">
                <label class="form-label fw-700">${escapeHtml(t('changePin'))}</label>
              </div>
              <div class="form-group">
                <label class="form-label">${escapeHtml(t('currentPin'))}</label>
                <input type="password" inputmode="numeric" maxlength="6" name="currentPin" class="form-control" required />
              </div>
              <div class="form-group">
                <label class="form-label">${escapeHtml(t('newPin'))}</label>
                <input type="password" inputmode="numeric" maxlength="6" name="newPin" class="form-control" placeholder="${escapeHtml(t('pinPlaceholder'))}" required />
              </div>
              <div class="form-group form-span-2">
                <label class="form-label">${escapeHtml(t('confirmPin'))}</label>
                <input type="password" inputmode="numeric" maxlength="6" name="confirmPin" class="form-control" required />
              </div>
              <div class="form-span-2">
                <button type="submit" class="btn btn-navy btn-sm">${icon('lock', 15)} ${escapeHtml(t('changePin'))}</button>
              </div>
            </form>
          </div>
        </div>
      </div>

      <!-- Per-Project Storage Usage -->
      <div class="card">
        <div class="card-header">
          <h2 class="card-title">${icon('projects', 18)} ${escapeHtml(t('perProjectStorage'))}</h2>
        </div>
        <div class="table-container" style="border:none;border-radius:0;">
          <table class="data-table">
            <thead>
              <tr>
                <th>${escapeHtml(t('houseNumber'))}</th>
                <th>${escapeHtml(t('projectName'))}</th>
                <th class="num">${escapeHtml(t('recordsCol'))}</th>
                <th class="num">${escapeHtml(t('photosCol'))}</th>
                <th class="num">${escapeHtml(t('approxSizeCol'))}</th>
                <th>${escapeHtml(t('actions'))}</th>
              </tr>
            </thead>
            <tbody>
              ${
                storage.perProjectBreakdown.length
                  ? storage.perProjectBreakdown.map((item) => `
                    <tr>
                      <td class="fw-700">${escapeHtml(item.project.houseNumber)}</td>
                      <td>${escapeHtml(item.project.name)} <span class="badge badge-neutral">${escapeHtml(item.project.status)}</span></td>
                      <td class="num">${item.recordCount}</td>
                      <td class="num">${item.attachmentCount}</td>
                      <td class="num fw-700">${escapeHtml(formatBytes(item.bytes))}</td>
                      <td>
                        <div class="table-actions">
                          <button type="button" class="btn btn-secondary btn-sm" data-adm-clean="${escapeHtml(item.project.id)}">${escapeHtml(t('deleteSelected'))}</button>
                          ${
                            item.project.status !== 'archived'
                              ? `<button type="button" class="btn btn-secondary btn-sm" data-adm-arch="${escapeHtml(item.project.id)}">${escapeHtml(t('archive'))}</button>`
                              : `<button type="button" class="btn btn-secondary btn-sm" data-adm-rest="${escapeHtml(item.project.id)}">${escapeHtml(t('restore'))}</button>`
                          }
                          <button type="button" class="btn btn-danger-soft btn-sm" data-adm-del="${escapeHtml(item.project.id)}">${escapeHtml(t('delete'))}</button>
                        </div>
                      </td>
                    </tr>
                  `).join('')
                  : `<tr><td colspan="6" class="text-muted" style="text-align:center;padding:24px;">${escapeHtml(t('noRecords'))}</td></tr>`
              }
            </tbody>
          </table>
        </div>
      </div>

      <!-- Safe Data Cleanup & PWA Installation -->
      <div class="grid-2-col">
        <div class="card">
          <div class="card-header">
            <h2 class="card-title">${icon('trash', 18)} ${escapeHtml(t('bulkCleanup'))}</h2>
          </div>
          <div class="card-body" style="display:flex;flex-direction:column;gap:10px;">
            <button type="button" class="btn btn-secondary" id="adm-backup-now">${icon('download', 16)} ${escapeHtml(t('exportFullBackup'))}</button>
            <button type="button" class="btn btn-secondary" id="adm-clean-orphans" ${orphans.length ? '' : 'disabled'}>
              ${icon('gallery', 16)} ${escapeHtml(t('deleteOrphanAttachments'))} (${orphans.length})
            </button>
            <button type="button" class="btn btn-secondary" id="adm-arch-completed" ${completedProjects.length ? '' : 'disabled'}>
              ${icon('archive', 16)} ${escapeHtml(t('archiveCompletedProjects'))} (${completedProjects.length})
            </button>
            <button type="button" class="btn btn-danger-soft" id="adm-factory-reset">
              ${icon('alert', 16)} ${escapeHtml(t('factoryReset'))}
            </button>
          </div>
        </div>

        <div class="card">
          <div class="card-header">
            <h2 class="card-title">${icon('smartphone', 18)} ${escapeHtml(t('pwaInstallGuide'))}</h2>
          </div>
          <div class="card-body" style="display:flex;flex-direction:column;gap:12px;font-size:0.86rem;">
            ${
              canPromptInstall()
                ? `<button type="button" class="btn btn-primary" id="adm-pwa-install">${icon('download', 16)} ${escapeHtml(t('installApp'))}</button>`
                : isAppInstalled()
                ? `<div class="badge badge-success" style="align-self:flex-start;">${escapeHtml(t('standaloneMode'))}</div>`
                : `<div class="badge badge-blue" style="align-self:flex-start;">${escapeHtml(t('installViaMenu'))}</div>`
            }
            <div><strong>Android Chrome:</strong> ${escapeHtml(t('pwaAndroidHint'))}</div>
            <div><strong>Windows / Desktop:</strong> ${escapeHtml(t('pwaDesktopHint'))}</div>
            <div><strong>Offline:</strong> ${escapeHtml(t('pwaOfflineHint'))}</div>
            <button type="button" class="btn btn-secondary btn-sm" id="adm-open-pwa-diag" style="align-self:flex-start;">${icon('sliders', 14)} Open PWA Diagnostics in Settings</button>
          </div>
        </div>
      </div>
    </div>
  `;

  container.querySelector('#adm-lock-btn').addEventListener('click', () => {
    adminSessionUnlocked = false;
    renderAdminPage(container, ctx);
  });

  container.querySelector('#adm-warn-backup')?.addEventListener('click', async () => {
    await exportBackupFile({ download: true });
    showToast({ type: 'success', title: 'Backup Exported' });
    await refreshData();
  });

  container.querySelector('#adm-storage-settings-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    await SettingsRepo.setMany({
      storageWarningThreshold: Number(fd.get('storageWarningThreshold')),
      perProjectTargetMB: Number(fd.get('perProjectTargetMB')),
      projectCapacityTarget: Number(fd.get('projectCapacityTarget')),
      backupReminderDays: Number(fd.get('backupReminderDays')),
    });
    showToast({ type: 'success', title: 'Storage settings updated' });
    await refreshData();
  });

  container.querySelector('#adm-persist-btn').addEventListener('click', async () => {
    const res = await requestPersistentStorage();
    if (!res.supported) {
      showToast({ type: 'info', title: 'Not Supported', message: 'This browser manages persistence automatically.' });
    } else if (res.granted) {
      showToast({ type: 'success', title: 'Persistent Storage Granted', message: 'Browser agreed not to evict local database automatically.' });
    } else {
      showToast({ type: 'warning', title: 'Standard Storage Active', message: 'Install the PWA to boost persistent storage approval.' });
    }
    renderAdminPage(container, ctx);
  });

  container.querySelector('#adm-toggle-theme').addEventListener('click', () => setTheme(ctx.theme === 'dark' ? 'light' : 'dark'));
  container.querySelector('#adm-toggle-lang').addEventListener('click', () => setLanguage(ctx.lang === 'en' ? 'ur' : 'en'));

  container.querySelector('#adm-change-pin-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const curHash = await hashPin(fd.get('currentPin'));
    if (curHash !== settings.adminPinHash) {
      showToast({ type: 'error', title: 'Current PIN Incorrect' });
      return;
    }
    const newP = String(fd.get('newPin') || '').trim();
    const confP = String(fd.get('confirmPin') || '').trim();
    if (!validatePin(newP)) {
      showToast({ type: 'error', title: 'Invalid PIN', message: 'Use 4 to 6 digits.' });
      return;
    }
    if (newP !== confP) {
      showToast({ type: 'error', title: 'Mismatch', message: 'New PIN and confirmation do not match.' });
      return;
    }
    await SettingsRepo.set('adminPinHash', await hashPin(newP));
    showToast({ type: 'success', title: 'Admin PIN Updated' });
    await refreshData();
  });

  container.querySelectorAll('[data-adm-clean]').forEach((b) => {
    b.addEventListener('click', () => {
      const proj = state.projects.find((p) => p.id === b.dataset.admClean);
      if (proj) openSelectiveCleanupModal(proj, { state, t, refreshData });
    });
  });

  container.querySelectorAll('[data-adm-arch]').forEach((b) => {
    b.addEventListener('click', async () => {
      await ProjectsRepo.archive(b.dataset.admArch);
      showToast({ type: 'info', title: t('projectArchived') });
      await refreshData();
    });
  });

  container.querySelectorAll('[data-adm-rest]').forEach((b) => {
    b.addEventListener('click', async () => {
      await ProjectsRepo.restore(b.dataset.admRest);
      showToast({ type: 'success', title: t('projectRestored') });
      await refreshData();
    });
  });

  container.querySelectorAll('[data-adm-del]').forEach((b) => {
    b.addEventListener('click', async () => {
      const proj = state.projects.find((p) => p.id === b.dataset.admDel);
      if (!proj) return;
      const ok = await confirmDialog({
        title: t('confirmDelete'),
        message: `Move project "${proj.houseNumber} - ${proj.name}" and ALL linked records & photos to Recently Deleted?`,
        confirmLabel: t('delete'),
        cancelLabel: t('cancel'),
        requireText: proj.houseNumber,
      });
      if (!ok) return;
      const trashEntry = await TrashRepo.moveProjectToTrash(proj.id);
      await refreshData();
      showToast({
        type: 'info',
        title: t('projectDeleted'),
        actionLabel: trashEntry ? t('undo') : '',
        onAction: trashEntry ? async () => { await TrashRepo.restore(trashEntry.id); await refreshData(); } : null,
      });
    });
  });

  container.querySelector('#adm-backup-now').addEventListener('click', async () => {
    await exportBackupFile({ download: true });
    showToast({ type: 'success', title: 'Backup Created' });
    await refreshData();
  });

  container.querySelector('#adm-clean-orphans').addEventListener('click', async () => {
    const ok = await confirmDialog({
      title: 'Clean Orphan Attachments',
      message: `Delete ${orphans.length} unlinked photo(s)?`,
      confirmLabel: t('delete'),
      cancelLabel: t('cancel'),
    });
    if (!ok) return;
    await deleteOrphanAttachments(orphans.map((o) => o.id));
    showToast({ type: 'success', title: 'Cleanup Complete' });
    await refreshData();
  });

  container.querySelector('#adm-arch-completed').addEventListener('click', async () => {
    const ok = await confirmDialog({
      title: 'Archive Completed Projects',
      message: `Move ${completedProjects.length} completed project(s) to archive?`,
      confirmLabel: t('archive'),
      cancelLabel: t('cancel'),
      danger: false,
    });
    if (!ok) return;
    for (const p of completedProjects) {
      await ProjectsRepo.archive(p.id);
    }
    showToast({ type: 'success', title: 'Completed Projects Archived' });
    await refreshData();
  });

  container.querySelector('#adm-factory-reset').addEventListener('click', async () => {
    const ok = await confirmDialog({
      title: 'Factory Reset Local Database',
      message: 'This permanently deletes ALL local projects, materials, workers, expenses, receipts, and backups on this device. Export a backup first!',
      confirmLabel: 'Erase Everything',
      cancelLabel: t('cancel'),
      requireText: 'DELETE ALL',
    });
    if (!ok) return;
    await clearAllStores();
    adminSessionUnlocked = false;
    showToast({ type: 'info', title: 'Local Database Cleared' });
    await refreshData();
    navigate('dashboard');
  });

  container.querySelector('#adm-pwa-install')?.addEventListener('click', async () => {
    await promptPwaInstall();
  });
  container.querySelector('#adm-open-pwa-diag')?.addEventListener('click', () => navigate('settings'));
}
