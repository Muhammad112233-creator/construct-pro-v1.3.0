/* ==========================================================================
   CONSTRUCT PRO — Custom Configuration & Extensible Custom Fields Helper
   ========================================================================== */

import { DEFAULT_CUSTOM_CONFIG } from '../database/schema.js';
import { escapeHtml } from './formatters.js';

export function getCustomConfig(state) {
  const userCfg = state?.settings?.customConfig || {};
  const mergeList = (key) => {
    const arr = Array.isArray(userCfg[key]) && userCfg[key].length ? userCfg[key] : DEFAULT_CUSTOM_CONFIG[key];
    return arr.map((item) => ({ ...item }));
  };
  return {
    materialCategories: mergeList('materialCategories'),
    materialUnits: mergeList('materialUnits'),
    expenseCategories: mergeList('expenseCategories'),
    paymentMethods: mergeList('paymentMethods'),
    projectStatuses: mergeList('projectStatuses'),
    feeCategories: mergeList('feeCategories'),
    feeAuthorities: mergeList('feeAuthorities'),
  };
}

export function resolveConfigLabel(state, groupKey, id, t = null) {
  const cfg = getCustomConfig(state);
  const found = (cfg[groupKey] || []).find((i) => i.id === id);
  if (found && !found.builtIn) return found.label;
  if (found && found.customLabel) return found.customLabel;

  if (t) {
    if (groupKey === 'materialCategories') {
      const k = `cat_${id}`;
      const res = t(k);
      if (res !== k) return res;
    } else if (groupKey === 'expenseCategories') {
      const k = `exp_${id}`;
      const res = t(k);
      if (res !== k) return res;
    } else if (groupKey === 'feeCategories') {
      const k = `feeCat_${id}`;
      const res = t(k);
      if (res !== k) return res;
    } else if (groupKey === 'feeAuthorities') {
      const k = `feeAuth_${id}`;
      const res = t(k);
      if (res !== k) return res;
    } else if (groupKey === 'paymentMethods') {
      const map = {
        cash: 'methodCash',
        bank_transfer: 'methodBank',
        easypaisa: 'methodEasypaisa',
        jazzcash: 'methodJazzcash',
        cheque: 'methodCheque',
        card: 'methodCard',
      };
      if (map[id]) return t(map[id]);
    } else if (groupKey === 'projectStatuses') {
      const map = {
        planning: 'statusPlanning',
        active: 'statusActive',
        on_hold: 'statusOnHold',
        completed: 'statusCompleted',
        archived: 'statusArchived',
      };
      if (map[id]) return t(map[id]);
    }
  }
  return found ? found.label : String(id || '—');
}

export function renderCustomFieldsSection(existingFields = [], t = null) {
  const fields = Array.isArray(existingFields) ? existingFields : [];
  const rowHtml = (f = { label: '', value: '' }) => `
    <div class="cf-row" style="display:grid;grid-template-columns:1fr 1fr auto;gap:8px;align-items:center;">
      <input type="text" class="form-control cf-label-in" placeholder="Field name (e.g. Gate Pass #)" value="${escapeHtml(f.label || '')}" />
      <input type="text" class="form-control cf-value-in" placeholder="Value" value="${escapeHtml(f.value || '')}" />
      <button type="button" class="btn btn-danger-soft btn-icon btn-sm cf-del-btn" title="Remove">×</button>
    </div>
  `;

  return `
    <div class="form-span-2" style="padding:12px;border:1px dashed var(--border-strong);border-radius:10px;background:var(--bg-surface-muted);">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px;">
        <span class="fs-xs fw-700" style="text-transform:uppercase;letter-spacing:0.5px;color:var(--text-secondary);">
          ${escapeHtml(t ? t('customFields') : 'Custom Fields')}
        </span>
        <button type="button" class="btn btn-secondary btn-sm cf-add-btn">+ ${escapeHtml(t ? t('addCustomField') : 'Add Field')}</button>
      </div>
      <div class="cf-rows-wrap" style="display:flex;flex-direction:column;gap:8px;">
        ${fields.map((f) => rowHtml(f)).join('')}
      </div>
    </div>
  `;
}

export function bindCustomFieldsEditor(rootEl) {
  if (!rootEl) return () => [];
  const wrap = rootEl.querySelector('.cf-rows-wrap');
  const addBtn = rootEl.querySelector('.cf-add-btn');
  if (!wrap || !addBtn) return () => [];

  const bindRowDelete = (row) => {
    row.querySelector('.cf-del-btn')?.addEventListener('click', () => row.remove());
  };
  wrap.querySelectorAll('.cf-row').forEach(bindRowDelete);

  addBtn.addEventListener('click', () => {
    const row = document.createElement('div');
    row.className = 'cf-row';
    row.style.cssText = 'display:grid;grid-template-columns:1fr 1fr auto;gap:8px;align-items:center;';
    row.innerHTML = `
      <input type="text" class="form-control cf-label-in" placeholder="Field name (e.g. Vehicle #)" />
      <input type="text" class="form-control cf-value-in" placeholder="Value" />
      <button type="button" class="btn btn-danger-soft btn-icon btn-sm cf-del-btn" title="Remove">×</button>
    `;
    bindRowDelete(row);
    wrap.appendChild(row);
  });

  return () => {
    const out = [];
    wrap.querySelectorAll('.cf-row').forEach((row) => {
      const label = row.querySelector('.cf-label-in')?.value?.trim() || '';
      const value = row.querySelector('.cf-value-in')?.value?.trim() || '';
      if (label && value !== '') out.push({ label, value });
    });
    return out;
  };
}

export function renderCustomFieldsSummary(customFields = []) {
  if (!Array.isArray(customFields) || !customFields.length) return '';
  return customFields
    .map((f) => `<span class="badge badge-neutral" title="${escapeHtml(f.label)}">${escapeHtml(f.label)}: ${escapeHtml(f.value)}</span>`)
    .join(' ');
}
