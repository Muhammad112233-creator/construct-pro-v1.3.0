/* ==========================================================================
   CONSTRUCT PRO — Client Reports, Export Center, Blank Templates & WhatsApp
   ========================================================================== */

import { icon } from '../components/icons.js';
import { openModal } from '../components/modal.js';
import { showToast } from '../components/toast.js';
import { openLightbox } from '../components/file-preview.js';
import { getCustomConfig, resolveConfigLabel } from '../utils/config-helper.js';
import { buildReportDataset } from '../reports/report-data.js';
import { generatePdfReport } from '../reports/pdf-report.js';
import { generateExcelReport } from '../reports/excel-report.js';
import { generateWordReport } from '../reports/word-report.js';
import { generateTxtReport } from '../reports/txt-report.js';
import { generateCsvReport } from '../reports/csv-report.js';
import { generateImageReport } from '../reports/image-report.js';
import {
  generateBlankExcelTemplates,
  generateBlankWordTemplates,
  generateBlankPdfTemplates,
} from '../reports/templates-report.js';
import { printStructuredSheet } from '../reports/print-view.js';
import { downloadBlobFile, shareReportFile } from '../utils/share.js';
import { escapeHtml, formatDate, formatDateTime, formatNumber, formatPKR, todayISO } from '../utils/formatters.js';

let reportState = {
  activeTab: 'statement', // 'statement' | 'export_center' | 'templates'
  projectId: '',
  period: 'all',
  fromDate: '',
  toDate: todayISO(),
  scope: 'complete',
  includeClientContact: true,
  selectedMatCats: [],
  selectedExpCats: [],
  selectedFeeCats: [],
  selectedFeeAuths: [],
  customTxFilterActive: false,
  selectedTxKeys: new Set(),
  templateType: 'pack',
};

const PERIOD_OPTIONS = [
  ['today', 'periodToday'],
  ['yesterday', 'periodYesterday'],
  ['last7', 'periodLast7'],
  ['last30', 'periodLast30'],
  ['month', 'periodMonth'],
  ['prev_month', 'periodPrevMonth'],
  ['custom', 'periodCustom'],
  ['all', 'periodAll'],
];

const SCOPE_OPTIONS = [
  ['complete', 'scopeComplete'],
  ['materials', 'scopeMaterials'],
  ['labour', 'scopeLabour'],
  ['expenses', 'scopeExpenses'],
  ['fees', 'scopeFees'],
];

export function renderReportsPage(container, ctx, params = {}) {
  const { state, t, lang } = ctx;
  const projects = state.projects || [];

  if (!projects.length) {
    container.innerHTML = `
      <div class="empty-state page-enter">
        <div class="empty-state-icon">${icon('reports', 28)}</div>
        <h3 class="empty-state-title">${escapeHtml(t('noRecords'))}</h3>
        <p class="empty-state-desc">${escapeHtml(t('reportsDesc'))}</p>
      </div>
    `;
    return;
  }

  if (params.projectId && (params.projectId === 'all' || projects.some((p) => p.id === params.projectId))) {
    reportState.projectId = params.projectId;
  } else if (!reportState.projectId || (reportState.projectId !== 'all' && !projects.some((p) => p.id === reportState.projectId))) {
    reportState.projectId = projects[0].id;
  }
  if (params.scope && SCOPE_OPTIONS.some(([val]) => val === params.scope)) {
    reportState.scope = params.scope;
  }
  if (params.tab) {
    reportState.activeTab = params.tab;
  }

  const getSelectedIdFilter = () => {
    if (!reportState.customTxFilterActive) return null;
    const matIds = new Set();
    const payIds = new Set();
    const expIds = new Set();
    const feeIds = new Set();
    reportState.selectedTxKeys.forEach((k) => {
      if (k.startsWith('mat:')) matIds.add(k.slice(4));
      else if (k.startsWith('pay:')) payIds.add(k.slice(4));
      else if (k.startsWith('exp:')) expIds.add(k.slice(4));
      else if (k.startsWith('fee:')) feeIds.add(k.slice(4));
    });
    return { materials: matIds, payments: payIds, expenses: expIds, fees: feeIds };
  };

  const getCurrentDataset = (override = {}) =>
    buildReportDataset(state, {
      projectId: override.projectId ?? reportState.projectId,
      period: override.period ?? reportState.period,
      fromDate: override.fromDate ?? reportState.fromDate,
      toDate: override.toDate ?? reportState.toDate,
      scope: override.scope ?? reportState.scope,
      includeClientContact: override.includeClientContact ?? reportState.includeClientContact,
      materialCategories: override.materialCategories ?? reportState.selectedMatCats,
      expenseCategories: override.expenseCategories ?? reportState.selectedExpCats,
      feeCategories: override.feeCategories ?? reportState.selectedFeeCats,
      feeAuthorities: override.feeAuthorities ?? reportState.selectedFeeAuths,
      selectedIds: override.selectedIds !== undefined ? override.selectedIds : getSelectedIdFilter(),
      t,
    });

  const buildSummaryText = (ds) => {
    const p = ds.project;
    return [
      `*CONSTRUCT PRO — Expense Report*`,
      `Project: ${p.houseNumber} (${p.name})`,
      `Client: ${p.clientName}`,
      `Period: ${ds.periodLabel}`,
      `Materials: ${formatPKR(ds.totals.totalMaterials)}`,
      `Labour: ${formatPKR(ds.totals.totalLabour)}`,
      `Other Expenses: ${formatPKR(ds.totals.totalExpenses)}`,
      `Fees & Docs: ${formatPKR(ds.totals.totalFees || 0)}`,
      `*Grand Total: ${formatPKR(ds.totals.grandTotal)}*`,
      `Remaining Budget: ${formatPKR(ds.totals.remainingBudget)}`,
    ].join('\n');
  };

  const generateFormatArtifact = async (format, ds) => {
    if (format === 'pdf') return generatePdfReport(ds, { t, lang });
    if (format === 'excel') {
      const res = await generateExcelReport(ds, t, { download: false });
      return { ...res, mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' };
    }
    if (format === 'word') {
      const res = await generateWordReport(ds, t, { download: false });
      return { ...res, mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' };
    }
    if (format === 'txt') {
      const res = generateTxtReport(ds, t, { download: false });
      return { ...res, mimeType: 'text/plain;charset=utf-8;' };
    }
    if (format === 'csv') return generateCsvReport(ds, { t });
    if (format === 'png') return generateImageReport(ds, { t, format: 'png' });
    if (format === 'jpeg') return generateImageReport(ds, { t, format: 'jpeg' });
    throw new Error(`Unsupported report format: ${format}`);
  };

  const handleDownload = async (format, override = {}) => {
    try {
      const ds = getCurrentDataset(override);
      if (!ds) return;
      const art = await generateFormatArtifact(format, ds);
      downloadBlobFile(art.blob, art.filename);
      showToast({ type: 'success', title: 'Report Downloaded', message: art.filename });
    } catch (err) {
      showToast({ type: 'error', title: 'Export Failed', message: err.message });
    }
  };

  const handleWhatsAppShare = async (format) => {
    try {
      const ds = getCurrentDataset();
      if (!ds) return;
      const art = await generateFormatArtifact(format, ds);
      const summaryText = buildSummaryText(ds);
      const result = await shareReportFile({
        blob: art.blob,
        filename: art.filename,
        mimeType: art.mimeType,
        title: `${ds.project.houseNumber} Expense Statement`,
        summaryText,
        clientPhone: ds.includeClientContact ? ds.project.clientPhone || '' : '',
      });

      if (result.shared) {
        showToast({ type: 'success', title: 'Shared Successfully', message: `Report shared (${art.filename}).` });
      } else if (result.cancelled) {
        showToast({ type: 'info', title: 'Share Cancelled', message: 'You closed the share sheet before sending.' });
      } else {
        openModal({
          title: t('shareWhatsApp'),
          size: 'sm',
          bodyHtml: `
            <div class="section-stack">
              <div class="system-banner">
                ${icon('download', 18)}
                <div>
                  <strong>File saved as ${escapeHtml(result.filename)}</strong>
                  <p class="fs-xs" style="margin-top:4px;">Your browser does not support automatic WhatsApp file attachments. Open WhatsApp below with the summary pre-filled and attach the downloaded file manually.</p>
                </div>
              </div>
              <a class="btn btn-whatsapp" href="${escapeHtml(result.waUrl)}" target="_blank" rel="noopener noreferrer">
                ${icon('whatsapp', 16)} Open WhatsApp Chat
              </a>
            </div>
          `,
        });
      }
    } catch (err) {
      showToast({ type: 'error', title: 'Share Failed', message: err.message });
    }
  };

  const openCategoryFilterModal = () => {
    const cfg = getCustomConfig(state);
    const matCats = cfg.materialCategories || [];
    const expCats = cfg.expenseCategories || [];
    const feeCats = cfg.feeCategories || [];
    const feeAuths = cfg.feeAuthorities || [];
    const bodyHtml = `
      <div class="section-stack">
        <div>
          <label class="form-label">${escapeHtml(t('materials'))} ${escapeHtml(t('category'))}</label>
          <div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:6px;">
            ${matCats.map((c) => `
              <label class="badge ${reportState.selectedMatCats.includes(c.id) ? 'badge-blue' : 'badge-neutral'}" style="cursor:pointer;padding:6px 10px;">
                <input type="checkbox" class="cat-mat-cb" value="${escapeHtml(c.id)}" ${reportState.selectedMatCats.includes(c.id) ? 'checked' : ''} style="margin-inline-end:6px;" />
                ${escapeHtml(resolveConfigLabel(state, 'materialCategories', c.id, t))}
              </label>
            `).join('')}
          </div>
        </div>
        <div>
          <label class="form-label">${escapeHtml(t('expenses'))} ${escapeHtml(t('category'))}</label>
          <div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:6px;">
            ${expCats.map((c) => `
              <label class="badge ${reportState.selectedExpCats.includes(c.id) ? 'badge-warning' : 'badge-neutral'}" style="cursor:pointer;padding:6px 10px;">
                <input type="checkbox" class="cat-exp-cb" value="${escapeHtml(c.id)}" ${reportState.selectedExpCats.includes(c.id) ? 'checked' : ''} style="margin-inline-end:6px;" />
                ${escapeHtml(resolveConfigLabel(state, 'expenseCategories', c.id, t))}
              </label>
            `).join('')}
          </div>
        </div>
        <div>
          <label class="form-label">${escapeHtml(t('feeCategory'))}</label>
          <div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:6px;">
            ${feeCats.map((c) => `
              <label class="badge ${reportState.selectedFeeCats.includes(c.id) ? 'badge-teal' : 'badge-neutral'}" style="cursor:pointer;padding:6px 10px;">
                <input type="checkbox" class="cat-fee-cb" value="${escapeHtml(c.id)}" ${reportState.selectedFeeCats.includes(c.id) ? 'checked' : ''} style="margin-inline-end:6px;" />
                ${escapeHtml(resolveConfigLabel(state, 'feeCategories', c.id, t))}
              </label>
            `).join('')}
          </div>
        </div>
        <div>
          <label class="form-label">${escapeHtml(t('feeAuthority'))}</label>
          <div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:6px;">
            ${feeAuths.map((a) => `
              <label class="badge ${reportState.selectedFeeAuths.includes(a.id) ? 'badge-blue' : 'badge-neutral'}" style="cursor:pointer;padding:6px 10px;">
                <input type="checkbox" class="auth-fee-cb" value="${escapeHtml(a.id)}" ${reportState.selectedFeeAuths.includes(a.id) ? 'checked' : ''} style="margin-inline-end:6px;" />
                ${escapeHtml(resolveConfigLabel(state, 'feeAuthorities', a.id, t))}
              </label>
            `).join('')}
          </div>
        </div>
      </div>
    `;
    openModal({
      title: t('filterCategories'),
      size: 'md',
      bodyHtml,
      footerHtml: `
        <button type="button" class="btn btn-secondary" id="cat-reset-btn">Show All</button>
        <button type="button" class="btn btn-primary" id="cat-apply-btn">Apply Filter</button>
      `,
      onMount: (modalEl, close) => {
        modalEl.querySelector('#cat-reset-btn').addEventListener('click', () => {
          reportState.selectedMatCats = [];
          reportState.selectedExpCats = [];
          reportState.selectedFeeCats = [];
          reportState.selectedFeeAuths = [];
          close();
          renderReportsPage(container, ctx);
        });
        modalEl.querySelector('#cat-apply-btn').addEventListener('click', () => {
          reportState.selectedMatCats = Array.from(modalEl.querySelectorAll('.cat-mat-cb:checked')).map((el) => el.value);
          reportState.selectedExpCats = Array.from(modalEl.querySelectorAll('.cat-exp-cb:checked')).map((el) => el.value);
          reportState.selectedFeeCats = Array.from(modalEl.querySelectorAll('.cat-fee-cb:checked')).map((el) => el.value);
          reportState.selectedFeeAuths = Array.from(modalEl.querySelectorAll('.auth-fee-cb:checked')).map((el) => el.value);
          close();
          renderReportsPage(container, ctx);
        });
      },
    });
  };

  const openTransactionPickerModal = () => {
    const baseDs = getCurrentDataset({ selectedIds: null });
    if (!baseDs) return;
    const rows = [
      ...baseDs.materials.map((m) => ({ key: `mat:${m.id}`, date: m.purchaseDate, kind: 'Material', title: m.name, amt: m.totalPrice })),
      ...baseDs.payments.map((p) => ({
        key: `pay:${p.id}`,
        date: p.paymentDate,
        kind: 'Labour',
        title: `${baseDs.workerMap.get(p.workerId)?.name || 'Worker'} (${p.paymentType})`,
        amt: p.amount,
      })),
      ...baseDs.expenses.map((e) => ({ key: `exp:${e.id}`, date: e.date, kind: 'Expense', title: e.description, amt: e.amount })),
      ...(baseDs.fees || []).map((f) => ({ key: `fee:${f.id}`, date: f.paymentDate, kind: 'Fee / Doc', title: f.description, amt: f.amount })),
    ].sort((a, b) => (b.date || '').localeCompare(a.date || ''));

    const allSelected = !reportState.customTxFilterActive;
    const bodyHtml = rows.length
      ? `
        <div class="section-stack">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <span class="fs-xs text-muted">${rows.length} matching records</span>
            <div style="display:flex;gap:8px;">
              <button type="button" class="btn btn-secondary btn-sm" id="tx-all-btn">Select All</button>
              <button type="button" class="btn btn-secondary btn-sm" id="tx-none-btn">Clear</button>
            </div>
          </div>
          <div style="max-height:360px;overflow:auto;border:1px solid var(--border-color);border-radius:10px;padding:6px;">
            ${rows
              .map(
                (r) => `
              <label style="display:flex;justify-content:space-between;align-items:center;padding:8px 10px;border-bottom:1px solid var(--border-color);cursor:pointer;gap:10px;">
                <span style="display:flex;align-items:center;gap:8px;min-width:0;">
                  <input type="checkbox" class="tx-pick-cb" value="${escapeHtml(r.key)}" ${allSelected || reportState.selectedTxKeys.has(r.key) ? 'checked' : ''} />
                  <span class="badge badge-neutral">${escapeHtml(r.kind)}</span>
                  <span class="fs-sm" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(formatDate(r.date, lang))} · ${escapeHtml(r.title)}</span>
                </span>
                <strong class="num fs-sm">${escapeHtml(formatPKR(r.amt))}</strong>
              </label>
            `
              )
              .join('')}
          </div>
        </div>
      `
      : `<p class="text-muted">${escapeHtml(t('noRecords'))}</p>`;

    openModal({
      title: t('selectTransactions'),
      size: 'md',
      bodyHtml,
      footerHtml: `
        <button type="button" class="btn btn-secondary" id="tx-reset-btn">Include All</button>
        <button type="button" class="btn btn-primary" id="tx-apply-btn">Apply Selection</button>
      `,
      onMount: (modalEl, close) => {
        modalEl.querySelector('#tx-all-btn')?.addEventListener('click', () => {
          modalEl.querySelectorAll('.tx-pick-cb').forEach((c) => (c.checked = true));
        });
        modalEl.querySelector('#tx-none-btn')?.addEventListener('click', () => {
          modalEl.querySelectorAll('.tx-pick-cb').forEach((c) => (c.checked = false));
        });
        modalEl.querySelector('#tx-reset-btn')?.addEventListener('click', () => {
          reportState.customTxFilterActive = false;
          reportState.selectedTxKeys = new Set();
          close();
          renderReportsPage(container, ctx);
        });
        modalEl.querySelector('#tx-apply-btn')?.addEventListener('click', () => {
          const checked = Array.from(modalEl.querySelectorAll('.tx-pick-cb:checked')).map((el) => el.value);
          reportState.customTxFilterActive = true;
          reportState.selectedTxKeys = new Set(checked);
          close();
          renderReportsPage(container, ctx);
        });
      },
    });
  };

  const ds = getCurrentDataset();
  const activeFilterChips = [
    ...reportState.selectedMatCats.map((c) => resolveConfigLabel(state, 'materialCategories', c, t)),
    ...reportState.selectedExpCats.map((c) => resolveConfigLabel(state, 'expenseCategories', c, t)),
    ...reportState.selectedFeeCats.map((c) => resolveConfigLabel(state, 'feeCategories', c, t)),
    ...reportState.selectedFeeAuths.map((a) => resolveConfigLabel(state, 'feeAuthorities', a, t)),
    ...(reportState.customTxFilterActive ? [`${reportState.selectedTxKeys.size} selected item(s)`] : []),
  ];

  const allSingleRecords = [
    ...(state.materials || []).map((m) => ({
      type: 'materials',
      id: m.id,
      projectId: m.projectId,
      date: m.purchaseDate,
      label: `[Material] ${m.name} — ${formatPKR(m.totalPrice)} (${formatDate(m.purchaseDate, lang)})`,
      selectedIds: { materials: new Set([m.id]), payments: new Set(), expenses: new Set(), fees: new Set() },
    })),
    ...(state.payments || []).map((p) => {
      const w = (state.labour || []).find((x) => x.id === p.workerId);
      return {
        type: 'labour',
        id: p.id,
        projectId: p.projectId,
        date: p.paymentDate,
        label: `[Payment] ${w ? w.name : 'Worker'} — ${formatPKR(p.amount)} (${formatDate(p.paymentDate, lang)})`,
        selectedIds: { materials: new Set(), payments: new Set([p.id]), expenses: new Set(), fees: new Set() },
      };
    }),
    ...(state.expenses || []).map((e) => ({
      type: 'expenses',
      id: e.id,
      projectId: e.projectId,
      date: e.date,
      label: `[Expense] ${e.description} — ${formatPKR(e.amount)} (${formatDate(e.date, lang)})`,
      selectedIds: { materials: new Set(), payments: new Set(), expenses: new Set([e.id]), fees: new Set() },
    })),
    ...(state.fees || []).map((f) => ({
      type: 'fees',
      id: f.id,
      projectId: f.projectId,
      date: f.paymentDate,
      label: `[Fee / Doc] ${f.description} — ${formatPKR(f.amount)} (${formatDate(f.paymentDate, lang)})`,
      selectedIds: { materials: new Set(), payments: new Set(), expenses: new Set(), fees: new Set([f.id]) },
    })),
  ].sort((a, b) => (b.date || '').localeCompare(a.date || ''));

  container.innerHTML = `
    <div class="section-stack page-enter">
      <div class="page-header">
        <div>
          <h1 class="page-header-title">${escapeHtml(t('reportsTitle'))} & ${escapeHtml(t('exportCenter'))}</h1>
          <p class="page-header-desc">${escapeHtml(t('reportsDesc'))}</p>
        </div>
      </div>

      <div class="tabs-bar">
        <button type="button" class="tab-btn ${reportState.activeTab === 'statement' ? 'active' : ''}" data-rtab="statement">${icon('reports', 15)} ${escapeHtml(t('clientReport'))}</button>
        <button type="button" class="tab-btn ${reportState.activeTab === 'export_center' ? 'active' : ''}" data-rtab="export_center">${icon('download', 15)} ${escapeHtml(t('exportCenter'))}</button>
        <button type="button" class="tab-btn ${reportState.activeTab === 'templates' ? 'active' : ''}" data-rtab="templates">${icon('printer', 15)} ${escapeHtml(t('blankTemplates'))}</button>
      </div>

      ${
        reportState.activeTab === 'statement'
          ? `
        <div class="card">
          <div class="card-body">
            <div class="form-grid">
              <div class="form-group">
                <label class="form-label">${escapeHtml(t('projects'))}</label>
                <select class="form-control" id="rep-project">
                  <option value="all" ${reportState.projectId === 'all' ? 'selected' : ''}>${escapeHtml(t('allProjectsPortfolio'))} (${projects.length})</option>
                  ${projects.map((p) => `<option value="${escapeHtml(p.id)}" ${p.id === reportState.projectId ? 'selected' : ''}>${escapeHtml(p.houseNumber)} — ${escapeHtml(p.name)}</option>`).join('')}
                </select>
              </div>
              <div class="form-group">
                <label class="form-label">${escapeHtml(t('reportPeriod'))}</label>
                <select class="form-control" id="rep-period">
                  ${PERIOD_OPTIONS.map(([val, key]) => `<option value="${val}" ${reportState.period === val ? 'selected' : ''}>${escapeHtml(t(key))}</option>`).join('')}
                </select>
              </div>
              <div class="form-group">
                <label class="form-label">${escapeHtml(t('exportScope'))}</label>
                <select class="form-control" id="rep-scope">
                  ${SCOPE_OPTIONS.map(([val, key]) => `<option value="${val}" ${reportState.scope === val ? 'selected' : ''}>${escapeHtml(t(key))}</option>`).join('')}
                </select>
              </div>
              ${
                reportState.period === 'custom'
                  ? `
                <div class="form-group">
                  <label class="form-label">${escapeHtml(t('fromDate'))}</label>
                  <input type="date" class="form-control" id="rep-from" value="${escapeHtml(reportState.fromDate)}" />
                </div>
                <div class="form-group">
                  <label class="form-label">${escapeHtml(t('toDate'))}</label>
                  <input type="date" class="form-control" id="rep-to" value="${escapeHtml(reportState.toDate)}" />
                </div>
              `
                  : ''
              }
            </div>

            <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px;margin-top:14px;">
              <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;">
                <button type="button" class="btn btn-secondary btn-sm" id="rep-cat-filter-btn">${icon('filter', 14)} ${escapeHtml(t('filterCategories'))}</button>
                <button type="button" class="btn btn-secondary btn-sm" id="rep-tx-picker-btn">${icon('check', 14)} ${escapeHtml(t('selectTransactions'))}</button>
                <label class="badge badge-neutral" style="cursor:pointer;padding:6px 10px;">
                  <input type="checkbox" id="rep-contact-toggle" ${reportState.includeClientContact ? 'checked' : ''} style="margin-inline-end:6px;" />
                  ${escapeHtml(t('includeClientContact'))}
                </label>
                ${activeFilterChips.map((chip) => `<span class="badge badge-blue">${escapeHtml(chip)}</span>`).join('')}
              </div>
            </div>

            <div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:16px;padding-top:14px;border-top:1px solid var(--border-color);">
              <button type="button" class="btn btn-primary btn-sm" id="exp-pdf-btn">${icon('pdf', 15)} ${escapeHtml(t('exportPdf'))}</button>
              <button type="button" class="btn btn-teal btn-sm" id="exp-excel-btn">${icon('excel', 15)} ${escapeHtml(t('exportExcel'))}</button>
              <button type="button" class="btn btn-secondary btn-sm" id="exp-word-btn">${icon('word', 15)} ${escapeHtml(t('exportWord'))}</button>
              <button type="button" class="btn btn-secondary btn-sm" id="exp-txt-btn">${icon('fileText', 15)} ${escapeHtml(t('exportTxt'))}</button>
              <button type="button" class="btn btn-secondary btn-sm" id="exp-csv-btn">${icon('download', 15)} ${escapeHtml(t('exportCsv'))}</button>
              <button type="button" class="btn btn-secondary btn-sm" id="exp-png-btn">${icon('image', 15)} ${escapeHtml(t('exportPng'))}</button>
              <button type="button" class="btn btn-secondary btn-sm" id="exp-jpg-btn">${icon('image', 15)} ${escapeHtml(t('exportJpeg'))}</button>
              <button type="button" class="btn btn-secondary btn-sm" id="exp-print-btn">${icon('printer', 15)} ${escapeHtml(t('printDocument'))}</button>
            </div>

            <div style="display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-top:10px;">
              <span class="fs-xs fw-600 text-muted">${icon('whatsapp', 14)} ${escapeHtml(t('shareWhatsApp'))}:</span>
              <button type="button" class="btn btn-whatsapp btn-sm" data-wa-fmt="pdf">PDF</button>
              <button type="button" class="btn btn-whatsapp btn-sm" data-wa-fmt="word">Word (.docx)</button>
              <button type="button" class="btn btn-whatsapp btn-sm" data-wa-fmt="excel">Excel (.xlsx)</button>
              <button type="button" class="btn btn-whatsapp btn-sm" data-wa-fmt="jpeg">Image (JPEG)</button>
            </div>
          </div>
        </div>

        ${
          ds
            ? `
          <div class="card">
            <div class="card-header">
              <div>
                <h3 class="card-title">${escapeHtml(ds.project.houseNumber)} — ${escapeHtml(ds.project.name)}</h3>
                <div class="fs-xs text-muted">
                  ${escapeHtml(t('clientName'))}: <strong>${escapeHtml(ds.project.clientName)}</strong>
                  ${ds.includeClientContact && ds.project.clientPhone ? ` · ${escapeHtml(ds.project.clientPhone)}` : ''}
                  · ${escapeHtml(t('reportPeriod'))}: <strong>${escapeHtml(ds.periodLabel)}</strong>
                  · ${escapeHtml(t('date'))}: <strong>${escapeHtml(formatDateTime(ds.generatedAt, lang))}</strong>
                </div>
              </div>
              <span class="badge badge-blue">${escapeHtml(t('clientReport'))}</span>
            </div>
            <div class="card-body section-stack">
              <div class="kpi-grid">
                <div class="kpi-card">
                  <div class="kpi-label">${escapeHtml(t('materials'))}</div>
                  <div class="kpi-value num">${escapeHtml(formatPKR(ds.totals.totalMaterials))}</div>
                  <div class="kpi-meta">${ds.materials.length} items</div>
                </div>
                <div class="kpi-card tone-teal">
                  <div class="kpi-label">${escapeHtml(t('labour'))}</div>
                  <div class="kpi-value num">${escapeHtml(formatPKR(ds.totals.totalLabour))}</div>
                  <div class="kpi-meta">${ds.payments.length} payments · ${ds.workers.length} workers</div>
                </div>
                <div class="kpi-card tone-warning">
                  <div class="kpi-label">${escapeHtml(t('expenses'))}</div>
                  <div class="kpi-value num">${escapeHtml(formatPKR(ds.totals.totalExpenses))}</div>
                  <div class="kpi-meta">${ds.expenses.length} records</div>
                </div>
                <div class="kpi-card tone-violet">
                  <div class="kpi-label">${escapeHtml(t('feesExpenses'))}</div>
                  <div class="kpi-value num">${escapeHtml(formatPKR(ds.totals.totalFees || 0))}</div>
                  <div class="kpi-meta">${(ds.fees || []).length} fees · Paid: ${escapeHtml(formatPKR(ds.totals.totalFeesPaid || 0, { compact: true }))} · Bal: ${escapeHtml(formatPKR(ds.totals.totalFeesRemaining || 0, { compact: true }))}</div>
                </div>
                <div class="kpi-card tone-navy">
                  <div class="kpi-label">${escapeHtml(t('grandTotal'))}</div>
                  <div class="kpi-value num">${escapeHtml(formatPKR(ds.totals.grandTotal))}</div>
                  <div class="kpi-meta">${escapeHtml(t('estimatedBudget'))}: ${escapeHtml(formatPKR(ds.totals.estimatedBudget))} · ${escapeHtml(ds.totals.remainingBudget < 0 ? t('overBudget') : t('remainingBudget'))}: ${escapeHtml(formatPKR(Math.abs(ds.totals.remainingBudget)))}</div>
                </div>
              </div>

              ${
                ds.materials.length
                  ? `
                <div>
                  <h4 style="margin-bottom:8px;">${escapeHtml(t('materials'))} (${ds.materials.length})</h4>
                  <div class="table-container">
                    <table class="data-table">
                      <thead><tr><th>${escapeHtml(t('date'))}</th>${ds.isPortfolio ? `<th>${escapeHtml(t('projects'))}</th>` : ''}<th>${escapeHtml(t('materialName'))}</th><th>${escapeHtml(t('quantity'))}</th><th class="num">${escapeHtml(t('unitPrice'))}</th><th>${escapeHtml(t('supplier'))}</th><th>${escapeHtml(t('receipt'))}</th><th class="num">${escapeHtml(t('totalPrice'))}</th></tr></thead>
                      <tbody>
                        ${ds.materials
                          .map((m) => {
                            const att = m.attachmentId ? ds.attachmentMap.get(m.attachmentId) : null;
                            const proj = ds.projectMap.get(m.projectId);
                            return `<tr>
                              <td>${escapeHtml(formatDate(m.purchaseDate, lang))}</td>
                              ${ds.isPortfolio ? `<td>${escapeHtml(proj?.houseNumber || '—')}</td>` : ''}
                              <td class="fw-600">${escapeHtml(m.name)}</td>
                              <td class="num">${formatNumber(m.quantity)} ${escapeHtml(m.unit)}</td>
                              <td class="num">${escapeHtml(formatPKR(m.unitPrice))}</td>
                              <td>${escapeHtml(m.supplier || '—')}</td>
                              <td>${att ? `<button type="button" class="btn btn-secondary btn-sm" data-rep-att="${escapeHtml(att.id)}">${escapeHtml(ds.receiptRef(m.attachmentId))}</button>` : '—'}</td>
                              <td class="num fw-700">${escapeHtml(formatPKR(m.totalPrice))}</td>
                            </tr>`;
                          })
                          .join('')}
                      </tbody>
                    </table>
                  </div>
                </div>
              `
                  : ''
              }

              ${
                ds.payments.length
                  ? `
                <div>
                  <h4 style="margin-bottom:8px;">${escapeHtml(t('paymentHistory'))} (${ds.payments.length})</h4>
                  <div class="table-container">
                    <table class="data-table">
                      <thead><tr><th>${escapeHtml(t('date'))}</th><th>${escapeHtml(t('workerName'))}</th><th>${escapeHtml(t('paymentType'))}</th><th>${escapeHtml(t('paymentMethod'))}</th><th>${escapeHtml(t('receipt'))}</th><th class="num">${escapeHtml(t('amount'))}</th></tr></thead>
                      <tbody>
                        ${ds.payments
                          .map((pay) => {
                            const w = ds.workerMap.get(pay.workerId);
                            const att = pay.attachmentId ? ds.attachmentMap.get(pay.attachmentId) : null;
                            return `<tr>
                              <td>${escapeHtml(formatDate(pay.paymentDate, lang))}</td>
                              <td class="fw-600">${escapeHtml(w ? `${w.name} (${w.designation})` : 'Worker')}</td>
                              <td>${escapeHtml(t(pay.paymentType) || pay.paymentType)}</td>
                              <td>${escapeHtml(pay.method || pay.paymentMethod || 'cash')}</td>
                              <td>${att ? `<button type="button" class="btn btn-secondary btn-sm" data-rep-att="${escapeHtml(att.id)}">${escapeHtml(ds.receiptRef(pay.attachmentId))}</button>` : '—'}</td>
                              <td class="num fw-700">${escapeHtml(formatPKR(pay.amount))}</td>
                            </tr>`;
                          })
                          .join('')}
                      </tbody>
                    </table>
                  </div>
                </div>
              `
                  : ''
              }

              ${
                ds.expenses.length
                  ? `
                <div>
                  <h4 style="margin-bottom:8px;">${escapeHtml(t('expenses'))} (${ds.expenses.length})</h4>
                  <div class="table-container">
                    <table class="data-table">
                      <thead><tr><th>${escapeHtml(t('date'))}</th><th>${escapeHtml(t('category'))}</th><th>${escapeHtml(t('description'))}</th><th>${escapeHtml(t('receipt'))}</th><th class="num">${escapeHtml(t('amount'))}</th></tr></thead>
                      <tbody>
                        ${ds.expenses
                          .map((e) => {
                            const att = e.attachmentId ? ds.attachmentMap.get(e.attachmentId) : null;
                            return `<tr>
                              <td>${escapeHtml(formatDate(e.date, lang))}</td>
                              <td><span class="badge badge-neutral">${escapeHtml(t(`exp_${e.category}`))}</span></td>
                              <td>${escapeHtml(e.description)}</td>
                              <td>${att ? `<button type="button" class="btn btn-secondary btn-sm" data-rep-att="${escapeHtml(att.id)}">${escapeHtml(ds.receiptRef(e.attachmentId))}</button>` : '—'}</td>
                              <td class="num fw-700">${escapeHtml(formatPKR(e.amount))}</td>
                            </tr>`;
                          })
                          .join('')}
                      </tbody>
                    </table>
                  </div>
                </div>
              `
                  : ''
              }

              ${
                (ds.fees || []).length
                  ? `
                <div>
                  <h4 style="margin-bottom:8px;">${escapeHtml(t('feesTitle'))} (${ds.fees.length})</h4>
                  <div class="table-container">
                    <table class="data-table">
                      <thead><tr><th>${escapeHtml(t('date'))}</th>${ds.isPortfolio ? `<th>${escapeHtml(t('projects'))}</th>` : ''}<th>${escapeHtml(t('feeCategory'))} &amp; ${escapeHtml(t('feeAuthority'))}</th><th>${escapeHtml(t('description'))}</th><th>${escapeHtml(t('depositType'))}</th><th>Docs</th><th class="num">${escapeHtml(t('paidAmount'))}</th><th class="num">${escapeHtml(t('remainingBalance'))}</th><th class="num">${escapeHtml(t('amount'))}</th></tr></thead>
                      <tbody>
                        ${ds.fees
                          .map((f) => {
                            const proj = ds.projectMap.get(f.projectId);
                            const auth = f.authority === 'other' && f.customAuthorityName ? f.customAuthorityName : resolveConfigLabel(state, 'feeAuthorities', f.authority, t);
                            const cat = resolveConfigLabel(state, 'feeCategories', f.category, t);
                            const firstAttId = f.attachmentIds?.[0] || f.attachmentId;
                            const att = firstAttId ? ds.attachmentMap.get(firstAttId) : null;
                            return `<tr>
                              <td>${escapeHtml(formatDate(f.paymentDate, lang))}</td>
                              ${ds.isPortfolio ? `<td>${escapeHtml(proj?.houseNumber || '—')}</td>` : ''}
                              <td><div class="fw-600">${escapeHtml(cat)}</div><div class="fs-xs text-muted">${escapeHtml(auth)}</div></td>
                              <td><div class="fw-600">${escapeHtml(f.description)}</div>${f.challanNumber ? `<div class="fs-xs text-muted">Challan: ${escapeHtml(f.challanNumber)}</div>` : ''}</td>
                              <td><span class="badge badge-neutral">${escapeHtml(f.depositType || 'non_refundable')}</span></td>
                              <td>${att ? `<button type="button" class="btn btn-secondary btn-sm" data-rep-att="${escapeHtml(att.id)}">${escapeHtml(ds.feeReceiptRefs(f))}</button>` : '—'}</td>
                              <td class="num">${escapeHtml(formatPKR(f.paidAmount))}</td>
                              <td class="num">${escapeHtml(formatPKR(f.remainingBalance))}</td>
                              <td class="num fw-700">${escapeHtml(formatPKR(f.amount))}</td>
                            </tr>`;
                          })
                          .join('')}
                      </tbody>
                    </table>
                  </div>
                </div>
              `
                  : ''
              }

              ${
                !ds.materials.length && !ds.payments.length && !ds.expenses.length && !(ds.fees || []).length
                  ? `<div class="empty-state"><p class="empty-state-desc">No transactions match the selected filters & reporting period.</p></div>`
                  : ''
              }
            </div>
          </div>
        `
            : ''
        }
      `
          : reportState.activeTab === 'export_center'
          ? `
        <div class="grid-2-col">
          <div class="card">
            <div class="card-body section-stack">
              <div class="fw-700">${escapeHtml(t('allProjectsPortfolio'))}</div>
              <p class="fs-sm text-muted">Export every project together in one multi-sheet Excel workbook, editable Word document, PDF, TXT, or CSV.</p>
              <div style="display:flex;flex-wrap:wrap;gap:8px;">
                <button type="button" class="btn btn-teal btn-sm" data-quick-exp="excel" data-quick-proj="all" data-quick-scope="complete">${icon('excel', 14)} Excel (.xlsx)</button>
                <button type="button" class="btn btn-primary btn-sm" data-quick-exp="pdf" data-quick-proj="all" data-quick-scope="complete">${icon('pdf', 14)} PDF</button>
                <button type="button" class="btn btn-secondary btn-sm" data-quick-exp="word" data-quick-proj="all" data-quick-scope="complete">${icon('word', 14)} Word (.docx)</button>
                <button type="button" class="btn btn-secondary btn-sm" data-quick-exp="txt" data-quick-proj="all" data-quick-scope="complete">${icon('fileText', 14)} TXT</button>
                <button type="button" class="btn btn-secondary btn-sm" data-quick-exp="csv" data-quick-proj="all" data-quick-scope="complete">${icon('download', 14)} CSV</button>
              </div>
            </div>
          </div>

          <div class="card">
            <div class="card-body section-stack">
              <div class="fw-700">${escapeHtml(t('scopeMaterials'))}</div>
              <p class="fs-sm text-muted">Full material purchase register with quantities, unit prices, supplier details, and receipt references.</p>
              <div style="display:flex;flex-wrap:wrap;gap:8px;">
                <button type="button" class="btn btn-teal btn-sm" data-quick-exp="excel" data-quick-scope="materials">Excel</button>
                <button type="button" class="btn btn-primary btn-sm" data-quick-exp="pdf" data-quick-scope="materials">PDF</button>
                <button type="button" class="btn btn-secondary btn-sm" data-quick-exp="word" data-quick-scope="materials">Word</button>
                <button type="button" class="btn btn-secondary btn-sm" data-quick-exp="txt" data-quick-scope="materials">TXT</button>
              </div>
            </div>
          </div>

          <div class="card">
            <div class="card-body section-stack">
              <div class="fw-700">${escapeHtml(t('scopeLabour'))}</div>
              <p class="fs-sm text-muted">Worker wage summaries, advances, bonuses, and payment disbursements.</p>
              <div style="display:flex;flex-wrap:wrap;gap:8px;">
                <button type="button" class="btn btn-teal btn-sm" data-quick-exp="excel" data-quick-scope="labour">Excel</button>
                <button type="button" class="btn btn-primary btn-sm" data-quick-exp="pdf" data-quick-scope="labour">PDF</button>
                <button type="button" class="btn btn-secondary btn-sm" data-quick-exp="word" data-quick-scope="labour">Word</button>
                <button type="button" class="btn btn-secondary btn-sm" data-quick-exp="txt" data-quick-scope="labour">TXT</button>
              </div>
            </div>
          </div>

          <div class="card">
            <div class="card-body section-stack">
              <div class="fw-700">${escapeHtml(t('scopeExpenses'))}</div>
              <p class="fs-sm text-muted">Daily site expenditures with categories, payment methods, and receipt references.</p>
              <div style="display:flex;flex-wrap:wrap;gap:8px;">
                <button type="button" class="btn btn-teal btn-sm" data-quick-exp="excel" data-quick-scope="expenses">Excel</button>
                <button type="button" class="btn btn-primary btn-sm" data-quick-exp="pdf" data-quick-scope="expenses">PDF</button>
                <button type="button" class="btn btn-secondary btn-sm" data-quick-exp="word" data-quick-scope="expenses">Word</button>
                <button type="button" class="btn btn-secondary btn-sm" data-quick-exp="txt" data-quick-scope="expenses">TXT</button>
              </div>
            </div>
          </div>

          <div class="card">
            <div class="card-body section-stack">
              <div class="fw-700">${escapeHtml(t('scopeFees'))}</div>
              <p class="fs-sm text-muted">DHA/LDA/Cantonment fees, NOCs, approvals, challans, remaining balances, and refundable deposits.</p>
              <div style="display:flex;flex-wrap:wrap;gap:8px;">
                <button type="button" class="btn btn-teal btn-sm" data-quick-exp="excel" data-quick-scope="fees">Excel</button>
                <button type="button" class="btn btn-primary btn-sm" data-quick-exp="pdf" data-quick-scope="fees">PDF</button>
                <button type="button" class="btn btn-secondary btn-sm" data-quick-exp="word" data-quick-scope="fees">Word</button>
                <button type="button" class="btn btn-secondary btn-sm" data-quick-exp="txt" data-quick-scope="fees">TXT</button>
              </div>
            </div>
          </div>
        </div>

        <div class="card">
          <div class="card-header">
            <h3 class="card-title">${escapeHtml(t('exportSingleRecord'))}</h3>
          </div>
          <div class="card-body section-stack">
            <p class="fs-sm text-muted">Choose any individual Material purchase, Labour payment, or Daily expense to generate a dedicated voucher/export.</p>
            ${
              allSingleRecords.length
                ? `
              <div class="form-grid">
                <div class="form-group form-span-2">
                  <select class="form-control" id="single-rec-select">
                    ${allSingleRecords.map((r, idx) => `<option value="${idx}">${escapeHtml(r.label)}</option>`).join('')}
                  </select>
                </div>
              </div>
              <div style="display:flex;flex-wrap:wrap;gap:8px;">
                <button type="button" class="btn btn-primary btn-sm" data-single-fmt="pdf">${icon('pdf', 14)} PDF</button>
                <button type="button" class="btn btn-teal btn-sm" data-single-fmt="excel">${icon('excel', 14)} Excel</button>
                <button type="button" class="btn btn-secondary btn-sm" data-single-fmt="word">${icon('word', 14)} Word</button>
                <button type="button" class="btn btn-secondary btn-sm" data-single-fmt="txt">${icon('fileText', 14)} TXT</button>
              </div>
            `
                : `<p class="text-muted">${escapeHtml(t('noRecords'))}</p>`
            }
          </div>
        </div>
      `
          : `
        <div class="card">
          <div class="card-header">
            <h3 class="card-title">${icon('printer', 18)} ${escapeHtml(t('blankTemplates'))}</h3>
          </div>
          <div class="card-body section-stack">
            <div class="system-banner">
              ${icon('shield', 18)}
              <div>
                <strong>${escapeHtml(t('blankTemplatesDesc'))}</strong>
                <p class="fs-xs" style="margin-top:4px;">These files contain structured headers, currency formats, formulas, and empty fillable grids only — zero sample transactions or fake numbers.</p>
              </div>
            </div>

            <div class="form-group" style="max-width:420px;">
              <label class="form-label">Select Blank Template Form</label>
              <select class="form-control" id="tpl-type-select">
                <option value="pack" ${reportState.templateType === 'pack' ? 'selected' : ''}>Complete Pack (All 6 Blank Forms)</option>
                <option value="material" ${reportState.templateType === 'material' ? 'selected' : ''}>Material Purchase Form</option>
                <option value="labour" ${reportState.templateType === 'labour' ? 'selected' : ''}>Labour Payment Register</option>
                <option value="expense" ${reportState.templateType === 'expense' ? 'selected' : ''}>Daily Expense Form</option>
                <option value="fee" ${reportState.templateType === 'fee' ? 'selected' : ''}>Fees, Approvals &amp; Documentation Form</option>
                <option value="project" ${reportState.templateType === 'project' ? 'selected' : ''}>Project Info Sheet</option>
                <option value="receipt" ${reportState.templateType === 'receipt' ? 'selected' : ''}>Bill & Payment Receipt Voucher</option>
              </select>
            </div>

            <div style="display:flex;flex-wrap:wrap;gap:10px;">
              <button type="button" class="btn btn-teal" id="tpl-excel-btn">${icon('excel', 16)} Blank Excel (.xlsx)</button>
              <button type="button" class="btn btn-secondary" id="tpl-word-btn">${icon('word', 16)} Blank Word (.docx)</button>
              <button type="button" class="btn btn-primary" id="tpl-pdf-btn">${icon('pdf', 16)} Blank Printable PDF (.pdf)</button>
            </div>
          </div>
        </div>
      `
      }
    </div>
  `;

  // Tab navigation
  container.querySelectorAll('[data-rtab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      reportState.activeTab = btn.dataset.rtab;
      renderReportsPage(container, ctx);
    });
  });

  // Statement filters
  container.querySelector('#rep-project')?.addEventListener('change', (e) => {
    reportState.projectId = e.target.value;
    reportState.customTxFilterActive = false;
    reportState.selectedTxKeys = new Set();
    renderReportsPage(container, ctx);
  });
  container.querySelector('#rep-period')?.addEventListener('change', (e) => {
    reportState.period = e.target.value;
    renderReportsPage(container, ctx);
  });
  container.querySelector('#rep-scope')?.addEventListener('change', (e) => {
    reportState.scope = e.target.value;
    renderReportsPage(container, ctx);
  });
  container.querySelector('#rep-from')?.addEventListener('change', (e) => {
    reportState.fromDate = e.target.value;
    renderReportsPage(container, ctx);
  });
  container.querySelector('#rep-to')?.addEventListener('change', (e) => {
    reportState.toDate = e.target.value;
    renderReportsPage(container, ctx);
  });
  container.querySelector('#rep-contact-toggle')?.addEventListener('change', (e) => {
    reportState.includeClientContact = e.target.checked;
    renderReportsPage(container, ctx);
  });
  container.querySelector('#rep-cat-filter-btn')?.addEventListener('click', openCategoryFilterModal);
  container.querySelector('#rep-tx-picker-btn')?.addEventListener('click', openTransactionPickerModal);

  // Format downloads
  container.querySelector('#exp-pdf-btn')?.addEventListener('click', () => handleDownload('pdf'));
  container.querySelector('#exp-excel-btn')?.addEventListener('click', () => handleDownload('excel'));
  container.querySelector('#exp-word-btn')?.addEventListener('click', () => handleDownload('word'));
  container.querySelector('#exp-txt-btn')?.addEventListener('click', () => handleDownload('txt'));
  container.querySelector('#exp-csv-btn')?.addEventListener('click', () => handleDownload('csv'));
  container.querySelector('#exp-png-btn')?.addEventListener('click', () => handleDownload('png'));
  container.querySelector('#exp-jpg-btn')?.addEventListener('click', () => handleDownload('jpeg'));
  container.querySelector('#exp-print-btn')?.addEventListener('click', () => {
    const ds = getCurrentDataset();
    if (!ds) return;
    const rows = [
      ...ds.materials.map((m) => [formatDate(m.purchaseDate, lang), 'Material', m.name, `${m.quantity} ${m.unit}`, formatPKR(m.totalPrice)]),
      ...ds.payments.map((p) => {
        const w = ds.workerMap.get(p.workerId);
        return [formatDate(p.paymentDate, lang), `Labour (${p.paymentType})`, w ? w.name : 'Worker', p.description || p.paymentMethod || '—', formatPKR(p.amount)];
      }),
      ...ds.expenses.map((e) => [formatDate(e.date, lang), `Expense (${e.category})`, e.description, e.paymentMethod || 'cash', formatPKR(e.amount)]),
      ...(ds.fees || []).map((f) => [formatDate(f.paymentDate, lang), `Fee (${f.authority})`, f.description, `Paid: ${formatPKR(f.paidAmount)} / Bal: ${formatPKR(f.remainingBalance)}`, formatPKR(f.amount)]),
    ].sort((a, b) => (b[0] || '').localeCompare(a[0] || ''));
    printStructuredSheet({
      title: 'Client Expense Statement',
      subtitle: `${ds.project.houseNumber} — ${ds.project.name} (${ds.periodLabel})`,
      refNo: ds.project.refNo || ds.project.houseNumber,
      metaRows: [
        ['Client Name', ds.project.clientName],
        ...(ds.includeClientContact && ds.project.clientPhone ? [['Client Phone', ds.project.clientPhone]] : []),
        ['Materials Total', formatPKR(ds.totals.totalMaterials)],
        ['Labour Total', formatPKR(ds.totals.totalLabour)],
        ['Other Expenses Total', formatPKR(ds.totals.totalExpenses)],
        ['Fees & Documentation Total', formatPKR(ds.totals.totalFees || 0)],
        ['Grand Total Expenditure', formatPKR(ds.totals.grandTotal)],
        ['Remaining Budget', formatPKR(ds.totals.remainingBudget)],
      ],
      tableHeaders: ['Date', 'Category / Type', 'Item / Description', 'Details', 'Amount (PKR)'],
      tableRows: rows,
      totalsRow: ['GRAND TOTAL', '', '', '', formatPKR(ds.totals.grandTotal)],
    });
  });

  container.querySelectorAll('[data-wa-fmt]').forEach((btn) => {
    btn.addEventListener('click', () => handleWhatsAppShare(btn.dataset.waFmt));
  });

  // Receipt lightbox inside preview
  container.querySelectorAll('[data-rep-att]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const att = ds?.attachmentMap?.get(btn.dataset.repAtt);
      if (att) openLightbox(att);
    });
  });

  // Quick scoped exports in Export Center
  container.querySelectorAll('[data-quick-exp]').forEach((btn) => {
    btn.addEventListener('click', () => {
      handleDownload(btn.dataset.quickExp, {
        projectId: btn.dataset.quickProj || reportState.projectId,
        scope: btn.dataset.quickScope || 'complete',
        period: 'all',
        selectedIds: null,
      });
    });
  });

  // Single record export
  container.querySelectorAll('[data-single-fmt]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(container.querySelector('#single-rec-select')?.value || 0);
      const rec = allSingleRecords[idx];
      if (!rec) return;
      handleDownload(btn.dataset.singleFmt, {
        projectId: rec.projectId,
        scope: rec.type,
        period: 'all',
        selectedIds: rec.selectedIds,
      });
    });
  });

  // Blank templates
  container.querySelector('#tpl-type-select')?.addEventListener('change', (e) => {
    reportState.templateType = e.target.value;
  });
  container.querySelector('#tpl-excel-btn')?.addEventListener('click', async () => {
    try {
      const res = await generateBlankExcelTemplates({ templateType: reportState.templateType });
      showToast({ type: 'success', title: 'Blank Excel Template Saved', message: res.filename });
    } catch (err) {
      showToast({ type: 'error', title: 'Template Failed', message: err.message });
    }
  });
  container.querySelector('#tpl-word-btn')?.addEventListener('click', async () => {
    try {
      const res = await generateBlankWordTemplates({ templateType: reportState.templateType });
      showToast({ type: 'success', title: 'Blank Word Template Saved', message: res.filename });
    } catch (err) {
      showToast({ type: 'error', title: 'Template Failed', message: err.message });
    }
  });
  container.querySelector('#tpl-pdf-btn')?.addEventListener('click', async () => {
    try {
      const res = await generateBlankPdfTemplates({ templateType: reportState.templateType });
      showToast({ type: 'success', title: 'Blank Printable PDF Saved', message: res.filename });
    } catch (err) {
      showToast({ type: 'error', title: 'Template Failed', message: err.message });
    }
  });
}
