/* ==========================================================================
   CONSTRUCT PRO — Settings, Custom Configuration, Data Import & PWA Status
   ========================================================================== */

import { icon } from '../components/icons.js';
import { openModal, confirmDialog } from '../components/modal.js';
import { showToast } from '../components/toast.js';
import { SettingsRepo, AuditLogRepo } from '../database/repositories.js';
import { DEFAULT_CUSTOM_CONFIG } from '../database/schema.js';
import { getCustomConfig } from '../utils/config-helper.js';
import { escapeHtml } from '../utils/formatters.js';
import { computeBudgetAlerts } from '../utils/finance.js';
import {
  canPromptInstall,
  isAppInstalled,
  promptPwaInstall,
  getPwaDiagnostics,
} from '../utils/pwa.js';
import { parseImportFile, applyDataImport } from '../utils/import-service.js';

export function renderSettings(container, ctx) {
  const { state, t, refresh } = ctx;
  let activeConfigTab = 'materialCategories';
  let pwaDiag = null;
  let importInspection = null;

  const groupsMeta = [
    { key: 'materialCategories', label: 'Material Categories' },
    { key: 'materialUnits', label: 'Material Units' },
    { key: 'expenseCategories', label: 'Expense Categories' },
    { key: 'feeCategories', label: 'Fee Categories' },
    { key: 'feeAuthorities', label: 'Fee Authorities' },
    { key: 'paymentMethods', label: 'Payment Methods' },
    { key: 'projectStatuses', label: 'Project Statuses' },
  ];

  const loadDiag = async () => {
    pwaDiag = await getPwaDiagnostics();
    render();
  };

  const render = () => {
    const cfg = getCustomConfig(state);
    const items = cfg[activeConfigTab] || [];
    const thresholdPct = Number(state.settings?.budgetAlertThresholdPct ?? 85);
    const budgetAlerts = computeBudgetAlerts(state, thresholdPct);
    const installedNow = isAppInstalled();
    const promptReady = canPromptInstall();

    container.innerHTML = `
      <div class="section-stack page-enter">
        <div class="page-header">
          <div>
            <h1 class="page-header-title">${escapeHtml(t('settingsConfig'))}</h1>
            <p class="page-header-desc">${escapeHtml(t('settingsConfigDesc'))}</p>
          </div>
        </div>

        <!-- PWA Installation & Offline Diagnostics -->
        <div class="card">
          <div class="card-header">
            <span class="card-title">${icon('smartphone', 18)} ${escapeHtml(t('pwaInstallTitle'))}</span>
            <span class="badge ${installedNow ? 'badge-success' : promptReady ? 'badge-blue' : 'badge-neutral'}">
              ${installedNow ? 'Installed (Standalone)' : promptReady ? 'Ready to Install' : 'Manual / Browser Menu'}
            </span>
          </div>
        <div class="card-body">
          ${
            installedNow
              ? `<div class="system-banner info" style="margin-bottom:14px;">
                  <div class="system-banner-content">${icon('check', 17)} <strong>${escapeHtml(t('standaloneMode'))}</strong></div>
                </div>`
              : promptReady
              ? `<div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;padding:12px;border-radius:10px;background:rgba(13,148,136,0.08);border:1px solid rgba(13,148,136,0.25);margin-bottom:14px;">
                  <div>
                    <div class="fw-700">${escapeHtml(t('pwaReadyPrompt'))}</div>
                    <div class="fs-xs text-muted">${escapeHtml(t('pwaOfflineHint'))}</div>
                  </div>
                  <button type="button" class="btn btn-teal" id="settings-pwa-install-btn">${icon('download', 16)} ${escapeHtml(t('installApp'))}</button>
                </div>`
              : `<div style="padding:12px;border-radius:10px;background:var(--bg-surface-muted);border:1px solid var(--border-color);margin-bottom:14px;">
                  <div class="fw-700" style="margin-bottom:6px;">${escapeHtml(t('installViaMenu'))}</div>
                  <ul class="fs-sm" style="margin:0;padding-left:18px;line-height:1.65;">
                    <li><strong>Android Chrome:</strong> ${escapeHtml(t('pwaAndroidHint'))}</li>
                    <li><strong>Desktop Chrome / Edge:</strong> ${escapeHtml(t('pwaDesktopHint'))}</li>
                    <li><strong>iPhone / iPad Safari:</strong> Tap Share (□↑) → Tap "Add to Home Screen".</li>
                  </ul>
                </div>`
          }

          ${
            pwaDiag
              ? `<div class="grid-2-col" style="gap:10px;">
                  <div class="fs-xs" style="padding:10px;border:1px solid var(--border-color);border-radius:8px;">
                    <strong>Secure Origin (HTTPS):</strong> ${pwaDiag.isSecureContext ? 'Yes' : 'No'} (${escapeHtml(pwaDiag.origin)})<br/>
                    <strong>Manifest Detected:</strong> ${pwaDiag.manifestOk ? `Yes (${escapeHtml(pwaDiag.manifest?.name || 'CONSTRUCT PRO')}, display=${escapeHtml(pwaDiag.manifest?.display)})` : 'Checking...'}<br/>
                    <strong>Required Icons (192 &amp; 512):</strong> ${pwaDiag.hasRequiredIcons ? 'Verified' : 'Missing'}
                  </div>
                  <div class="fs-xs" style="padding:10px;border:1px solid var(--border-color);border-radius:8px;">
                    <strong>Service Worker Supported:</strong> ${pwaDiag.swSupported ? 'Yes' : 'No'}<br/>
                    <strong>SW Registration:</strong> ${pwaDiag.swRegistered ? `Active (${escapeHtml(pwaDiag.swState)})` : 'Not active in this context'}<br/>
                    <strong>Auto-Prompt Eligible:</strong> ${pwaDiag.canPromptInstall ? 'Yes (beforeinstallprompt ready)' : 'Browser controls prompt timing'}
                  </div>
                </div>`
              : `<div class="fs-xs text-muted">Checking PWA installation diagnostics...</div>`
          }
        </div>
      </div>

      <!-- Budget Alert Thresholds -->
      <div class="card">
        <div class="card-header">
          <span class="card-title">${icon('alert', 18)} ${escapeHtml(t('budgetAlerts'))}</span>
          <span class="badge ${budgetAlerts.length > 0 ? 'badge-warning' : 'badge-success'}">${budgetAlerts.length} Active Alert(s)</span>
        </div>
        <div class="card-body">
          <form id="cfg-budget-form" style="display:flex;align-items:flex-end;gap:12px;flex-wrap:wrap;margin-bottom:14px;">
            <div class="form-group" style="max-width:240px;margin:0;">
              <label class="form-label">${escapeHtml(t('budgetThreshold'))}</label>
              <input type="number" id="cfg-threshold-in" class="form-control" min="10" max="100" value="${thresholdPct}" />
            </div>
            <button type="submit" class="btn btn-primary">${escapeHtml(t('save'))}</button>
          </form>
          ${
            budgetAlerts.length > 0
              ? `<div style="display:flex;flex-direction:column;gap:8px;">
                  ${budgetAlerts
                    .map(
                      (a) => `
                    <div class="system-banner ${a.level === 'critical' ? 'warning' : 'info'}" style="margin:0;">
                      <div class="system-banner-content">
                        ${icon('alert', 16)}
                        <span><strong>${escapeHtml(a.project.houseNumber)} — ${escapeHtml(a.project.name)}</strong>: ${a.utilizationPct}% used (${a.level === 'critical' ? 'Over Budget!' : 'Approaching Budget'})</span>
                      </div>
                    </div>
                  `
                    )
                    .join('')}
                </div>`
              : `<div class="fs-sm text-muted">No active projects currently exceed ${thresholdPct}% of their estimated budget.</div>`
          }
        </div>
      </div>

      <!-- Custom Configuration Manager -->
      <div class="card">
        <div class="card-header">
          <span class="card-title">${icon('sliders', 18)} Custom Categories, Units, Payment Methods &amp; Statuses</span>
          <button type="button" class="btn btn-secondary btn-sm" id="cfg-reset-btn">Reset Tab Defaults</button>
        </div>
        <div class="card-body">
          <div class="tabs-bar" style="margin-bottom:14px;">
            ${groupsMeta
              .map(
                (g) => `<button type="button" class="tab-btn ${activeConfigTab === g.key ? 'active' : ''}" data-cfg-tab="${g.key}">${escapeHtml(g.label)}</button>`
              )
              .join('')}
          </div>

          <form id="cfg-add-form" style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:14px;">
            <input type="text" id="cfg-new-label" class="form-control" style="flex:1;min-width:220px;" placeholder="Add new item label (e.g. Solar / Inverter, Brass, Wire Transfer...)" required />
            <button type="submit" class="btn btn-primary">${icon('plus', 15)} Add Option</button>
          </form>

          <div class="table-container">
            <table class="data-table">
              <thead>
                <tr><th>Key / ID</th><th>Display Label</th><th>Source</th><th>Actions</th></tr>
              </thead>
              <tbody>
                ${items
                  .map(
                    (item) => `
                  <tr>
                    <td><code>${escapeHtml(item.id)}</code></td>
                    <td class="fw-700">${escapeHtml(item.customLabel || item.label)}</td>
                    <td><span class="badge ${item.builtIn ? 'badge-neutral' : 'badge-blue'}">${item.builtIn ? 'Built-in' : 'Custom'}</span></td>
                    <td>
                      <div style="display:flex;gap:6px;">
                        <button type="button" class="btn btn-secondary btn-sm cfg-rename-btn" data-id="${escapeHtml(item.id)}">${icon('edit', 14)} Rename</button>
                        ${
                          !item.builtIn
                            ? `<button type="button" class="btn btn-danger-soft btn-sm cfg-del-btn" data-id="${escapeHtml(item.id)}">${icon('trash', 14)}</button>`
                            : ''
                        }
                      </div>
                    </td>
                  </tr>
                `
                  )
                  .join('')}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <!-- Validated Excel & CSV Data Import -->
      <div class="card">
        <div class="card-header">
          <span class="card-title">${icon('upload', 18)} ${escapeHtml(t('importData'))}</span>
        </div>
        <div class="card-body">
          <p class="fs-sm text-muted" style="margin-bottom:12px;">
            Import structured data from <code>.xlsx</code> or <code>.csv</code> files (including filled CONSTRUCT PRO blank forms or exported sheets) with automatic validation, duplicate checks, and row-by-row preview before saving.
          </p>

          <form id="imp-form" class="form-grid" style="margin-bottom:14px;">
            <div class="form-group">
              <label class="form-label">Target Data Type</label>
              <select name="targetType" id="imp-type" class="form-control">
                <option value="materials">Material Purchases</option>
                <option value="expenses">Daily Site Expenses</option>
                <option value="fees">Fees, Approvals &amp; Documentation</option>
                <option value="projects">Projects</option>
                <option value="labour">Workers / Labour</option>
                <option value="suppliers">Suppliers &amp; Contractors</option>
              </select>
            </div>
            <div class="form-group">
              <label class="form-label">Fallback Project (if file omits Project column)</label>
              <select name="defaultProjectId" id="imp-proj" class="form-control">
                ${(state.projects || []).map((p) => `<option value="${p.id}">${escapeHtml(p.houseNumber)} — ${escapeHtml(p.name)}</option>`).join('')}
              </select>
            </div>
            <div class="form-group form-span-2">
              <label class="form-label">Choose .xlsx or .csv File</label>
              <input type="file" id="imp-file" class="form-control" accept=".xlsx,.csv" />
            </div>
          </form>

          ${
            importInspection
              ? `<div style="border:1px solid var(--border-color);border-radius:10px;padding:12px;margin-top:12px;">
                  <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:10px;">
                    <div>
                      <strong>${escapeHtml(importInspection.fileName)}</strong> ·
                      <span class="badge badge-success">${importInspection.readyCount} Ready</span>
                      <span class="badge badge-warning">${importInspection.duplicateCount} Duplicate(s)</span>
                      <span class="badge badge-danger">${importInspection.invalidCount} Invalid</span>
                    </div>
                    <div style="display:flex;gap:8px;align-items:center;">
                      <label class="fs-xs" style="display:inline-flex;align-items:center;gap:6px;">
                        <input type="checkbox" id="imp-inc-dupes" /> Include duplicates
                      </label>
                      <button type="button" class="btn btn-primary btn-sm" id="imp-apply-btn">Confirm Import</button>
                    </div>
                  </div>
                  <div class="table-container" style="max-height:280px;">
                    <table class="data-table">
                      <thead><tr><th>Row #</th><th>Status</th><th>Parsed Summary</th><th>Notes / Errors</th></tr></thead>
                      <tbody>
                        ${importInspection.rows
                          .slice(0, 60)
                          .map(
                            (r) => `
                          <tr>
                            <td>${r.rowNumber}</td>
                            <td><span class="badge ${r.status === 'ready' ? 'badge-success' : r.status === 'duplicate' ? 'badge-warning' : 'badge-danger'}">${r.status.toUpperCase()}</span></td>
                            <td>${escapeHtml(r.summary)}</td>
                            <td class="fs-xs text-muted">${escapeHtml(r.errors.join(' ') || (r.duplicates[0]?.label ? `Matches: ${r.duplicates[0].label}` : 'Valid'))}</td>
                          </tr>
                        `
                          )
                          .join('')}
                      </tbody>
                    </table>
                  </div>
                </div>`
              : ''
          }
        </div>
      </div>
      </div>
    `;

    container.querySelector('#settings-pwa-install-btn')?.addEventListener('click', async () => {
      const res = await promptPwaInstall();
      if (res.outcome === 'accepted') {
        showToast('CONSTRUCT PRO installed!', 'success');
      }
      await loadDiag();
    });

    container.querySelector('#cfg-budget-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const val = Math.max(10, Math.min(100, Number(container.querySelector('#cfg-threshold-in').value || 85)));
      await SettingsRepo.set('budgetAlertThresholdPct', val);
      await AuditLogRepo.log({ action: 'update', entityType: 'settings', title: `Budget alert threshold set to ${val}%` });
      showToast(`Budget alert threshold saved (${val}%).`, 'success');
      await refresh();
    });

    container.querySelectorAll('[data-cfg-tab]').forEach((b) => {
      b.addEventListener('click', () => {
        activeConfigTab = b.dataset.cfgTab;
        render();
      });
    });

    container.querySelector('#cfg-add-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const label = container.querySelector('#cfg-new-label').value.trim();
      if (!label) return;
      const slug = label.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || `custom_${Date.now()}`;
      if (items.some((i) => i.id === slug || i.label.toLowerCase() === label.toLowerCase())) {
        showToast('An option with that name or key already exists.', 'warning');
        return;
      }
      const nextCfg = getCustomConfig(state);
      nextCfg[activeConfigTab].push({ id: slug, label, builtIn: false });
      await SettingsRepo.set('customConfig', nextCfg);
      await AuditLogRepo.log({ action: 'update', entityType: 'config', title: `Added ${activeConfigTab}: ${label}` });
      showToast(`Added "${label}".`, 'success');
      await refresh();
    });

    container.querySelector('#cfg-reset-btn')?.addEventListener('click', async () => {
      const ok = await confirmDialog({
        title: 'Reset Configuration Tab?',
        message: 'Restore default options for this tab (existing records keep their stored values)?',
      });
      if (!ok) return;
      const nextCfg = getCustomConfig(state);
      nextCfg[activeConfigTab] = DEFAULT_CUSTOM_CONFIG[activeConfigTab].map((x) => ({ ...x }));
      await SettingsRepo.set('customConfig', nextCfg);
      showToast('Tab defaults restored.', 'info');
      await refresh();
    });

    container.querySelectorAll('.cfg-rename-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = items.find((i) => i.id === btn.dataset.id);
        if (!target) return;
        openModal({
          title: `Rename "${target.customLabel || target.label}"`,
          size: 'sm',
          bodyHtml: `
            <form id="cfg-ren-form">
              <div class="form-group">
                <label class="form-label">Display Label</label>
                <input type="text" id="cfg-ren-in" class="form-control" required value="${escapeHtml(target.customLabel || target.label)}" />
              </div>
            </form>
          `,
          footerHtml: `
            <button type="button" class="btn btn-secondary" id="cfg-ren-cancel">Cancel</button>
            <button type="submit" form="cfg-ren-form" class="btn btn-primary">Save</button>
          `,
          onMount: (backdrop, closeModal) => {
            backdrop.querySelector('#cfg-ren-cancel')?.addEventListener('click', closeModal);
            backdrop.querySelector('#cfg-ren-form')?.addEventListener('submit', async (e) => {
              e.preventDefault();
              const newLabel = backdrop.querySelector('#cfg-ren-in').value.trim();
              if (!newLabel) return;
              const nextCfg = getCustomConfig(state);
              nextCfg[activeConfigTab] = nextCfg[activeConfigTab].map((it) =>
                it.id === target.id ? { ...it, label: it.builtIn ? it.label : newLabel, customLabel: it.builtIn ? newLabel : undefined } : it
              );
              await SettingsRepo.set('customConfig', nextCfg);
              closeModal();
              showToast('Option updated.', 'success');
              await refresh();
            });
          },
        });
      });
    });

    container.querySelectorAll('.cfg-del-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const nextCfg = getCustomConfig(state);
        nextCfg[activeConfigTab] = nextCfg[activeConfigTab].filter((it) => it.id !== btn.dataset.id);
        await SettingsRepo.set('customConfig', nextCfg);
        showToast('Custom option deleted.', 'info');
        await refresh();
      });
    });

    container.querySelector('#imp-file')?.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const targetType = container.querySelector('#imp-type').value;
        const defaultProjectId = container.querySelector('#imp-proj').value;
        importInspection = await parseImportFile(file, { targetType, defaultProjectId, state });
        render();
      } catch (err) {
        showToast(err.message || 'Could not parse import file.', 'error');
      }
    });

    container.querySelector('#imp-apply-btn')?.addEventListener('click', async () => {
      if (!importInspection) return;
      const includeDupes = Boolean(container.querySelector('#imp-inc-dupes')?.checked);
      const res = await applyDataImport(importInspection, { includeDuplicates: includeDupes });
      importInspection = null;
      showToast(`Imported ${res.imported} record(s). Skipped ${res.skipped}.`, 'success');
      await refresh();
    });
  };

  render();
  loadDiag();
}
