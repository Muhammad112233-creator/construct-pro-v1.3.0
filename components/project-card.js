/* ==========================================================================
   CONSTRUCT PRO — Distinctive Architectural Project Card
   ========================================================================== */

import { icon } from './icons.js';
import { escapeHtml, formatPKR } from '../utils/formatters.js';

export function getStatusBadge(status, t, state = null) {
  const map = {
    planning: { cls: 'badge-blue', label: t('statusPlanning') },
    active: { cls: 'badge-teal', label: t('statusActive') },
    on_hold: { cls: 'badge-warning', label: t('statusOnHold') },
    completed: { cls: 'badge-success', label: t('statusCompleted') },
    archived: { cls: 'badge-neutral', label: t('statusArchived') },
  };
  const custom = state?.settings?.customConfig?.projectStatuses?.find((s) => s.id === status);
  const info = map[status] || { cls: 'badge-blue', label: custom?.label || status };
  return `<span class="badge ${info.cls}">${escapeHtml(custom?.customLabel || info.label)}</span>`;
}

export function renderProjectCard(pf, { t, state = null, showActions = true } = {}) {
  const {
    project,
    totalExpenditure,
    remainingBudget,
    utilizationPct,
    materialTotal = 0,
    labourCost = 0,
    dailyExpenseTotal = 0,
    feesTotal = 0,
    feesRemaining = 0,
  } = pf;
  const clampedPct = Math.min(100, Math.max(0, utilizationPct));
  const fillClass = utilizationPct > 100 ? 'over' : utilizationPct >= 85 ? 'warn' : '';
  const isOver = remainingBudget < 0;

  return `
    <article class="project-card status-${escapeHtml(project.status)}" data-project-id="${escapeHtml(project.id)}">
      <div class="project-card-banner">
        <div class="project-card-stripe"></div>
        <div class="project-card-top-row">
          <span class="house-chip">
            ${icon('projects', 14)}
            <span>${escapeHtml(project.houseNumber)}</span>
            ${project.refNo ? `<span class="fs-xs" style="opacity:0.75;margin-left:4px;">· ${escapeHtml(project.refNo)}</span>` : ''}
          </span>
          ${getStatusBadge(project.status, t, state)}
        </div>
        <h3 class="project-card-title" data-open-project="${escapeHtml(project.id)}">
          ${escapeHtml(project.name)}
        </h3>
        <div class="project-card-meta">
          <span class="project-card-meta-item">
            ${icon('labour', 14)}
            <span>${escapeHtml(project.clientName)}</span>
          </span>
          <span class="project-card-meta-item">
            ${icon('mapPin', 14)}
            <span>${escapeHtml([project.phaseBlock, project.location].filter(Boolean).join(', ') || '—')}</span>
          </span>
        </div>
      </div>

      <div class="project-card-body">
        <div class="project-finance-pair">
          <div class="finance-mini-box">
            <div class="finance-mini-label">${escapeHtml(t('totalExpenditure'))}</div>
            <div class="finance-mini-value num">${escapeHtml(formatPKR(totalExpenditure))}</div>
          </div>
          <div class="finance-mini-box">
            <div class="finance-mini-label">${escapeHtml(isOver ? t('overBudget') : t('remainingBudget'))}</div>
            <div class="finance-mini-value num ${isOver ? 'text-danger' : 'text-success'}">
              ${escapeHtml(formatPKR(Math.abs(remainingBudget)))}
            </div>
          </div>
        </div>

        <div class="progress-block">
          <div class="progress-header">
            <span>${escapeHtml(t('budgetUtilization'))}</span>
            <span class="num">${utilizationPct}% · ${escapeHtml(formatPKR(project.estimatedBudget, { compact: true }))}</span>
          </div>
          <div class="progress-track">
            <div class="progress-fill ${fillClass}" style="width:${clampedPct}%;"></div>
          </div>
        </div>

        <div style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px;margin-top:10px;padding-top:10px;border-top:1px dashed var(--border-color);font-size:0.7rem;">
          <div>
            <div class="text-muted">${escapeHtml(t('materials'))}</div>
            <div class="fw-700 num">${escapeHtml(formatPKR(materialTotal, { compact: true }))}</div>
          </div>
          <div>
            <div class="text-muted">${escapeHtml(t('labour'))}</div>
            <div class="fw-700 num">${escapeHtml(formatPKR(labourCost, { compact: true }))}</div>
          </div>
          <div>
            <div class="text-muted">${escapeHtml(t('expenses'))}</div>
            <div class="fw-700 num">${escapeHtml(formatPKR(dailyExpenseTotal, { compact: true }))}</div>
          </div>
          <div>
            <div class="text-muted">${escapeHtml(t('fees'))}</div>
            <div class="fw-700 num" style="color:var(--violet-600,#7C3AED);">${escapeHtml(formatPKR(feesTotal, { compact: true }))}${feesRemaining > 0 ? `<span class="text-warning" title="${escapeHtml(t('remainingBalance'))}"> *</span>` : ''}</div>
          </div>
        </div>
      </div>

      ${
        showActions
          ? `
        <div class="project-card-footer">
          <button type="button" class="btn btn-primary btn-sm" data-open-project="${escapeHtml(project.id)}">
            ${icon('eye', 14)} ${escapeHtml(t('viewDetails'))}
          </button>
          <div style="display:flex;gap:6px;">
            <button type="button" class="btn btn-secondary btn-icon btn-sm" data-edit-project="${escapeHtml(project.id)}" title="${escapeHtml(t('edit'))}">
              ${icon('edit', 14)}
            </button>
            ${
              project.status === 'archived'
                ? `<button type="button" class="btn btn-secondary btn-icon btn-sm" data-restore-project="${escapeHtml(project.id)}" title="${escapeHtml(t('restore'))}">${icon('restore', 14)}</button>`
                : `<button type="button" class="btn btn-secondary btn-icon btn-sm" data-archive-project="${escapeHtml(project.id)}" title="${escapeHtml(t('archive'))}">${icon('archive', 14)}</button>`
            }
          </div>
        </div>
      `
          : ''
      }
    </article>
  `;
}
