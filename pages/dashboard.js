/* ==========================================================================
   CONSTRUCT PRO — Stage 3: Main Dashboard
   All KPIs, charts, and feeds strictly derived from actual IndexedDB records.
   ========================================================================== */

import { icon } from '../components/icons.js';
import { renderProjectCard } from '../components/project-card.js';
import { renderMonthlyBarChart, renderDonutChart } from '../components/charts.js';
import { showToast } from '../components/toast.js';
import { computePortfolioFinance, buildUnifiedTransactions, computeBudgetAlerts, computeReminderAlerts } from '../utils/finance.js';
import { seedSampleProject } from '../utils/demo-seed.js';
import { escapeHtml, formatDate, formatPKR, todayISO } from '../utils/formatters.js';
import { openProjectModal } from './projects.js';
import { openMaterialModal } from './materials.js';
import { openPaymentModal } from './labour.js';
import { openExpenseModal } from './expenses.js';
import { openFeeModal } from './fees.js';

export function renderDashboardPage(container, ctx) {
  const { state, t, lang, navigate, refreshData } = ctx;
  const portfolio = computePortfolioFinance(state, { includeArchived: false });
  const recentTx = buildUnifiedTransactions(state).slice(0, 8);
  const recentProjects = portfolio.projectSummaries.slice(0, 4);
  const thresholdPct = Number(state.settings?.budgetAlertThresholdPct ?? 85);
  const budgetAlerts = computeBudgetAlerts(state, thresholdPct);
  const remAlerts = computeReminderAlerts(state);

  const todayFormatted = formatDate(todayISO(), lang);

  container.innerHTML = `
    <div class="section-stack page-enter">
      <!-- Welcome Hero Banner -->
      <section class="dashboard-hero">
        <div class="hero-content" style="display:flex;align-items:flex-start;gap:16px;">
          <div style="width:54px;height:54px;padding:7px;border-radius:14px;background:rgba(255,255,255,0.95);box-shadow:0 8px 20px rgba(0,0,0,0.22);flex-shrink:0;">
            <img src="./assets/logo/logo-mark.svg" alt="CONSTRUCT PRO" />
          </div>
          <div>
            <div class="hero-date-pill">
              ${icon('calendar', 14)}
              <span>${escapeHtml(todayFormatted)}</span>
            </div>
            <h1 class="hero-title">${escapeHtml(t('welcomeTitle'))}</h1>
            <p class="hero-subtitle">${escapeHtml(t('welcomeSubtitle'))}</p>
          </div>
        </div>
        <div class="hero-summary-box">
          <div class="fs-xs" style="color:rgba(255,255,255,0.75);">${escapeHtml(t('totalExpenditure'))}</div>
          <div class="kpi-value num" style="color:#FFFFFF;margin:4px 0;">${escapeHtml(formatPKR(portfolio.totalExpenditure))}</div>
          <div class="fs-xs" style="color:#5EEAD4;">
            ${escapeHtml(t('remainingBudgets'))}: <strong class="num">${escapeHtml(formatPKR(portfolio.remainingBudgets))}</strong>
          </div>
        </div>
      </section>

      <!-- Quick Actions -->
      <section>
        <div style="font-size:0.85rem;font-weight:700;color:var(--text-secondary);margin-bottom:10px;text-transform:uppercase;letter-spacing:0.6px;">
          ${escapeHtml(t('quickActions'))}
        </div>
        <div class="quick-actions-grid">
          <button type="button" class="quick-action-btn" id="qa-new-project">
            <span class="quick-action-icon">${icon('plus', 18)}</span>
            <span>${escapeHtml(t('addNewProject'))}</span>
          </button>
          <button type="button" class="quick-action-btn" id="qa-new-material">
            <span class="quick-action-icon">${icon('materials', 18)}</span>
            <span>${escapeHtml(t('addMaterial'))}</span>
          </button>
          <button type="button" class="quick-action-btn teal" id="qa-new-labour">
            <span class="quick-action-icon">${icon('labour', 18)}</span>
            <span>${escapeHtml(t('addLabourPayment'))}</span>
          </button>
          <button type="button" class="quick-action-btn amber" id="qa-new-expense">
            <span class="quick-action-icon">${icon('expenses', 18)}</span>
            <span>${escapeHtml(t('addDailyExpense'))}</span>
          </button>
          <button type="button" class="quick-action-btn violet" id="qa-new-fee">
            <span class="quick-action-icon">${icon('fees', 18)}</span>
            <span>${escapeHtml(t('addFeeExpense'))}</span>
          </button>
          <button type="button" class="quick-action-btn green" id="qa-view-reports">
            <span class="quick-action-icon">${icon('reports', 18)}</span>
            <span>${escapeHtml(t('viewReports'))}</span>
          </button>
          <button type="button" class="quick-action-btn" id="qa-manage-backups">
            <span class="quick-action-icon">${icon('backup', 18)}</span>
            <span>${escapeHtml(t('manageBackups'))}</span>
          </button>
        </div>
      </section>

      ${
        budgetAlerts.length > 0 || remAlerts.pending.length > 0
          ? `<section class="grid-2-col">
              <div class="card" style="${budgetAlerts.length ? 'border-left:4px solid var(--danger-500);' : ''}">
                <div class="card-header">
                  <h2 class="card-title">${icon('alert', 17)} ${escapeHtml(t('budgetAlerts'))}</h2>
                  <button type="button" class="btn btn-ghost btn-sm" id="dash-alerts-analytics">${escapeHtml(t('analytics'))}</button>
                </div>
                <div class="card-body">
                  ${
                    budgetAlerts.length
                      ? budgetAlerts.slice(0, 3).map((a) => `
                          <div style="display:flex;justify-content:space-between;align-items:center;padding:6px 0;border-bottom:1px solid var(--border-color);font-size:0.84rem;">
                            <span class="fw-600">${escapeHtml(a.project.houseNumber)} — ${escapeHtml(a.project.name)}</span>
                            <span class="badge ${a.level === 'critical' ? 'badge-danger' : 'badge-warning'}">${a.utilizationPct}%</span>
                          </div>
                        `).join('')
                      : `<p class="fs-sm text-muted">All active projects are under ${thresholdPct}% budget utilization.</p>`
                  }
                </div>
              </div>
              <div class="card" style="${remAlerts.overdue.length ? 'border-left:4px solid var(--warning-500);' : ''}">
                <div class="card-header">
                  <h2 class="card-title">${icon('bell', 17)} ${escapeHtml(t('reminders'))} (${remAlerts.pending.length})</h2>
                  <button type="button" class="btn btn-ghost btn-sm" id="dash-open-reminders">${escapeHtml(t('viewAll'))}</button>
                </div>
                <div class="card-body">
                  ${
                    remAlerts.pending.length
                      ? remAlerts.pending.slice(0, 3).map((r) => `
                          <div style="display:flex;justify-content:space-between;align-items:center;padding:6px 0;border-bottom:1px solid var(--border-color);font-size:0.84rem;">
                            <span class="fw-600">${escapeHtml(r.title)}</span>
                            <span class="badge ${r.dueDate < todayISO() ? 'badge-danger' : 'badge-blue'}">${escapeHtml(formatDate(r.dueDate, lang))}</span>
                          </div>
                        `).join('')
                      : `<p class="fs-sm text-muted">No pending reminders. Add payment or delivery alerts in Reminders.</p>`
                  }
                </div>
              </div>
            </section>`
          : ''
      }

      <!-- Portfolio KPI Grid -->
      <section class="kpi-grid">
        <div class="kpi-card tone-navy">
          <div class="kpi-top">
            <span class="kpi-label">${escapeHtml(t('totalProjects'))}</span>
            <span class="kpi-icon">${icon('projects', 18)}</span>
          </div>
          <div class="kpi-value num">${portfolio.totalProjectsCount}</div>
          <div class="kpi-meta">
            <span>${escapeHtml(t('activeProjects'))}: <strong class="num">${portfolio.activeProjectsCount}</strong></span>
            <span>·</span>
            <span>${escapeHtml(t('completedProjects'))}: <strong class="num">${portfolio.completedProjectsCount}</strong></span>
          </div>
        </div>

        <div class="kpi-card">
          <div class="kpi-top">
            <span class="kpi-label">${escapeHtml(t('materialExpenses'))}</span>
            <span class="kpi-icon">${icon('materials', 18)}</span>
          </div>
          <div class="kpi-value num">${escapeHtml(formatPKR(portfolio.materialExpenses))}</div>
          <div class="kpi-meta">${state.materials.length} bills</div>
        </div>

        <div class="kpi-card tone-teal">
          <div class="kpi-top">
            <span class="kpi-label">${escapeHtml(t('labourPayments'))}</span>
            <span class="kpi-icon">${icon('labour', 18)}</span>
          </div>
          <div class="kpi-value num">${escapeHtml(formatPKR(portfolio.labourExpenses))}</div>
          <div class="kpi-meta">${state.labour.length} workers · Cash: ${escapeHtml(formatPKR(portfolio.labourCashPaid, { compact: true }))}</div>
        </div>

        <div class="kpi-card tone-warning">
          <div class="kpi-top">
            <span class="kpi-label">${escapeHtml(t('otherExpenses'))}</span>
            <span class="kpi-icon">${icon('expenses', 18)}</span>
          </div>
          <div class="kpi-value num">${escapeHtml(formatPKR(portfolio.otherExpenses))}</div>
          <div class="kpi-meta">${state.expenses.length} entries</div>
        </div>

        <div class="kpi-card tone-violet" style="cursor:pointer;" id="dash-kpi-fees">
          <div class="kpi-top">
            <span class="kpi-label">${escapeHtml(t('feesExpenses'))}</span>
            <span class="kpi-icon">${icon('fees', 18)}</span>
          </div>
          <div class="kpi-value num">${escapeHtml(formatPKR(portfolio.feesExpenses))}</div>
          <div class="kpi-meta">${(state.fees || []).length} fees · Pending: ${escapeHtml(formatPKR(portfolio.feesPending, { compact: true }))}</div>
        </div>
      </section>

      <!-- Charts Section -->
      <section class="grid-asymmetric">
        <div class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">${icon('analytics', 18)} ${escapeHtml(t('monthlyExpenseChart'))}</h2>
            </div>
            <button type="button" class="btn btn-ghost btn-sm" id="dash-open-analytics">${escapeHtml(t('viewAll'))}</button>
          </div>
          <div class="card-body">
            <div class="chart-canvas-wrap">
              <canvas id="dash-monthly-canvas"></canvas>
            </div>
            <div class="chart-legend">
              <span class="legend-item"><span class="legend-swatch" style="background:#2563EB;"></span> ${escapeHtml(t('materials'))}</span>
              <span class="legend-item"><span class="legend-swatch" style="background:#0D9488;"></span> ${escapeHtml(t('labour'))}</span>
              <span class="legend-item"><span class="legend-swatch" style="background:#F59E0B;"></span> ${escapeHtml(t('expenses'))}</span>
              <span class="legend-item"><span class="legend-swatch" style="background:#7C3AED;"></span> ${escapeHtml(t('fees'))}</span>
            </div>
          </div>
        </div>

        <div class="card">
          <div class="card-header">
            <h2 class="card-title">${icon('wallet', 18)} ${escapeHtml(t('expenseShareChart'))}</h2>
          </div>
          <div class="card-body">
            <div class="chart-canvas-wrap" style="height:240px;">
              <canvas id="dash-donut-canvas"></canvas>
            </div>
            <div style="display:flex;flex-direction:column;gap:8px;margin-top:12px;font-size:0.82rem;">
              <div style="display:flex;justify-content:space-between;">
                <span class="legend-item"><span class="legend-swatch" style="background:#2563EB;"></span> ${escapeHtml(t('materialExpenses'))}</span>
                <strong class="num">${escapeHtml(formatPKR(portfolio.materialExpenses))}</strong>
              </div>
              <div style="display:flex;justify-content:space-between;">
                <span class="legend-item"><span class="legend-swatch" style="background:#0D9488;"></span> ${escapeHtml(t('labourPayments'))}</span>
                <strong class="num">${escapeHtml(formatPKR(portfolio.labourExpenses))}</strong>
              </div>
              <div style="display:flex;justify-content:space-between;">
                <span class="legend-item"><span class="legend-swatch" style="background:#F59E0B;"></span> ${escapeHtml(t('otherExpenses'))}</span>
                <strong class="num">${escapeHtml(formatPKR(portfolio.otherExpenses))}</strong>
              </div>
              <div style="display:flex;justify-content:space-between;">
                <span class="legend-item"><span class="legend-swatch" style="background:#7C3AED;"></span> ${escapeHtml(t('feesExpenses'))}</span>
                <strong class="num">${escapeHtml(formatPKR(portfolio.feesExpenses))}</strong>
              </div>
            </div>
          </div>
        </div>
      </section>

      <!-- Recent Projects -->
      <section>
        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:12px;">
          <h2 class="card-title">${icon('projects', 19)} ${escapeHtml(t('recentProjects'))}</h2>
          ${
            state.projects.length
              ? `<button type="button" class="btn btn-secondary btn-sm" id="dash-view-all-proj">${escapeHtml(t('viewAll'))}</button>`
              : ''
          }
        </div>
        ${
          recentProjects.length
            ? `<div class="projects-grid">${recentProjects.map((pf) => renderProjectCard(pf, { t, state })).join('')}</div>`
            : `
          <div class="empty-state">
            <div class="empty-state-icon">${icon('projects', 28)}</div>
            <h3 class="empty-state-title">${escapeHtml(t('noProjectsYetTitle'))}</h3>
            <p class="empty-state-desc">${escapeHtml(t('noProjectsYetDesc'))}</p>
            <div style="display:flex;flex-wrap:wrap;gap:10px;justify-content:center;">
              <button type="button" class="btn btn-primary" id="dash-empty-create">
                ${icon('plus', 16)} ${escapeHtml(t('addNewProject'))}
              </button>
              <button type="button" class="btn btn-secondary" id="dash-load-demo">
                ${icon('sparkles' in {} ? 'sparkles' : 'projects', 16)} ${escapeHtml(t('loadDemoProject'))}
              </button>
            </div>
          </div>
        `
        }
      </section>

      <!-- Recent Transactions -->
      <section class="card">
        <div class="card-header">
          <h2 class="card-title">${icon('expenses', 18)} ${escapeHtml(t('recentTransactions'))}</h2>
        </div>
        <div class="card-body">
          ${
            recentTx.length
              ? `
            <div class="tx-feed">
              ${recentTx.map((tx) => `
                <div class="tx-row">
                  <div class="tx-left">
                    <div class="tx-dot ${tx.type}">
                      ${icon(tx.type === 'material' ? 'materials' : tx.type === 'labour' ? 'labour' : tx.type === 'fee' ? 'fees' : 'expenses', 17)}
                    </div>
                    <div style="min-width:0;">
                      <div class="tx-title">${escapeHtml(tx.title)}</div>
                      <div class="tx-sub">${escapeHtml(tx.projectLabel)} · ${escapeHtml(formatDate(tx.date, lang))}</div>
                    </div>
                  </div>
                  <div class="tx-amount num">${escapeHtml(formatPKR(tx.amount))}</div>
                </div>
              `).join('')}
            </div>
          `
              : `<p class="text-muted fs-sm">${escapeHtml(t('noTransactionsYet'))}</p>`
          }
        </div>
      </section>
    </div>
  `;

  // Wire Quick Actions
  container.querySelector('#qa-new-project').addEventListener('click', () => openProjectModal({ attachments: state.attachments, state, t, onSaved: refreshData }));
  container.querySelector('#qa-new-material').addEventListener('click', () => openMaterialModal({ state, t, onSaved: refreshData }));
  container.querySelector('#qa-new-labour').addEventListener('click', () => openPaymentModal({ state, t, onSaved: refreshData }));
  container.querySelector('#qa-new-expense').addEventListener('click', () => openExpenseModal({ state, t, onSaved: refreshData }));
  container.querySelector('#qa-new-fee').addEventListener('click', () => openFeeModal({ state, t, onSaved: refreshData }));
  container.querySelector('#dash-kpi-fees')?.addEventListener('click', () => navigate('fees'));
  container.querySelector('#qa-view-reports').addEventListener('click', () => navigate('reports'));
  container.querySelector('#qa-manage-backups').addEventListener('click', () => navigate('backup'));
  container.querySelector('#dash-open-analytics')?.addEventListener('click', () => navigate('analytics'));
  container.querySelector('#dash-alerts-analytics')?.addEventListener('click', () => navigate('analytics'));
  container.querySelector('#dash-open-reminders')?.addEventListener('click', () => navigate('reminders'));
  container.querySelector('#dash-view-all-proj')?.addEventListener('click', () => navigate('projects'));

  // Empty state actions
  container.querySelector('#dash-empty-create')?.addEventListener('click', () => openProjectModal({ attachments: state.attachments, state, t, onSaved: refreshData }));
  container.querySelector('#dash-load-demo')?.addEventListener('click', async (e) => {
    e.currentTarget.disabled = true;
    await seedSampleProject();
    showToast({ type: 'success', title: 'Sample Project Ready', message: t('demoLoadedMsg') });
    await refreshData();
  });

  // Project cards navigation/actions
  container.querySelectorAll('[data-open-project]').forEach((btn) => {
    btn.addEventListener('click', () => navigate('project-detail', { id: btn.dataset.openProject }));
  });
  container.querySelectorAll('[data-edit-project]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const proj = state.projects.find((p) => p.id === btn.dataset.editProject);
      if (proj) openProjectModal({ existing: proj, attachments: state.attachments, state, t, onSaved: refreshData });
    });
  });

  // Render Charts after layout paint
  requestAnimationFrame(() => {
    renderMonthlyBarChart(container.querySelector('#dash-monthly-canvas'), portfolio.monthlySeries);
    renderDonutChart(
      container.querySelector('#dash-donut-canvas'),
      [
        { label: t('materials'), value: portfolio.materialExpenses, color: '#2563EB' },
        { label: t('labour'), value: portfolio.labourExpenses, color: '#0D9488' },
        { label: t('expenses'), value: portfolio.otherExpenses, color: '#F59E0B' },
        { label: t('fees'), value: portfolio.feesExpenses, color: '#7C3AED' },
      ],
      {
        centerLabel: t('total'),
        centerValue: formatPKR(portfolio.totalExpenditure, { compact: true }),
      }
    );
  });
}
