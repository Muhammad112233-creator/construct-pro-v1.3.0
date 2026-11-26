/* ==========================================================================
   CONSTRUCT PRO — Stage 9: Financial Analytics & Project Comparison Dashboard
   ========================================================================== */

import { icon } from '../components/icons.js';
import { renderMonthlyBarChart, renderDonutChart, renderProjectComparisonChart } from '../components/charts.js';
import { computePortfolioFinance, computeBudgetAlerts } from '../utils/finance.js';
import { resolveConfigLabel } from '../utils/config-helper.js';
import { escapeHtml, formatPKR, roundMoney } from '../utils/formatters.js';
import { printStructuredSheet } from '../reports/print-view.js';

let analyticsProjectFilter = 'all';
let selectedCompareIds = [];

export function renderAnalyticsPage(container, ctx) {
  const { state, t, navigate } = ctx;

  const scopedState = analyticsProjectFilter === 'all'
    ? state
    : {
        ...state,
        projects: state.projects.filter((p) => p.id === analyticsProjectFilter),
        materials: state.materials.filter((m) => m.projectId === analyticsProjectFilter),
        labour: state.labour.filter((l) => l.projectId === analyticsProjectFilter),
        payments: state.payments.filter((p) => p.projectId === analyticsProjectFilter),
        expenses: state.expenses.filter((e) => e.projectId === analyticsProjectFilter),
        fees: (state.fees || []).filter((f) => f.projectId === analyticsProjectFilter),
        fee_payments: (state.fee_payments || []).filter((fp) => fp.projectId === analyticsProjectFilter),
      };

  const portfolio = computePortfolioFinance(scopedState, { includeArchived: analyticsProjectFilter !== 'all' });
  const thresholdPct = Number(state.settings?.budgetAlertThresholdPct ?? 85);
  const budgetAlerts = computeBudgetAlerts(state, thresholdPct);

  // Full portfolio summaries for side-by-side comparison picker
  const allPortfolio = computePortfolioFinance(state, { includeArchived: true });
  const activeSelection = selectedCompareIds.length > 0
    ? allPortfolio.projectSummaries.filter((pf) => selectedCompareIds.includes(pf.project.id))
    : portfolio.projectSummaries;

  const matCatTotals = new Map();
  for (const m of scopedState.materials) {
    matCatTotals.set(m.category, roundMoney((matCatTotals.get(m.category) || 0) + roundMoney(m.totalPrice)));
  }
  const expCatTotals = new Map();
  for (const e of scopedState.expenses) {
    expCatTotals.set(e.category, roundMoney((expCatTotals.get(e.category) || 0) + roundMoney(e.amount)));
  }
  const feeCatTotals = new Map();
  const feeAuthTotals = new Map();
  for (const f of scopedState.fees || []) {
    feeCatTotals.set(f.category, roundMoney((feeCatTotals.get(f.category) || 0) + roundMoney(f.amount)));
    const authKey = f.authority === 'other' && f.customAuthorityName ? f.customAuthorityName : f.authority;
    feeAuthTotals.set(authKey, roundMoney((feeAuthTotals.get(authKey) || 0) + roundMoney(f.amount)));
  }

  const matCategoriesSorted = Array.from(matCatTotals.entries()).sort((a, b) => b[1] - a[1]);
  const expCategoriesSorted = Array.from(expCatTotals.entries()).sort((a, b) => b[1] - a[1]);
  const feeCategoriesSorted = Array.from(feeCatTotals.entries()).sort((a, b) => b[1] - a[1]);
  const feeAuthoritiesSorted = Array.from(feeAuthTotals.entries()).sort((a, b) => b[1] - a[1]);

  container.innerHTML = `
    <div class="section-stack page-enter">
      <div class="page-header">
        <div>
          <h1 class="page-header-title">${escapeHtml(t('financialAnalytics'))}</h1>
          <p class="page-header-desc">${escapeHtml(t('financialAnalyticsDesc'))}</p>
        </div>
        <div class="page-header-actions">
          <select class="form-control filter-select" id="ana-proj-filter">
            <option value="all" ${analyticsProjectFilter === 'all' ? 'selected' : ''}>${escapeHtml(t('allProjects'))}</option>
            ${state.projects.map((p) => `<option value="${escapeHtml(p.id)}" ${analyticsProjectFilter === p.id ? 'selected' : ''}>${escapeHtml(p.houseNumber)} · ${escapeHtml(p.name)}</option>`).join('')}
          </select>
          <button type="button" class="btn btn-secondary" id="ana-print-compare">${icon('printer', 15)} ${escapeHtml(t('printDocument'))}</button>
          <button type="button" class="btn btn-primary" id="ana-open-reports">${icon('reports', 16)} ${escapeHtml(t('viewReports'))}</button>
        </div>
      </div>

      ${
        budgetAlerts.length > 0
          ? `<div class="card" style="border-left:4px solid var(--danger-500);">
              <div class="card-header">
                <h2 class="card-title">${icon('alert', 18)} ${escapeHtml(t('budgetAlerts'))} (Threshold: ${thresholdPct}%)</h2>
                <span class="badge badge-danger">${budgetAlerts.length} Flagged</span>
              </div>
              <div class="card-body" style="display:flex;flex-wrap:wrap;gap:10px;">
                ${budgetAlerts
                  .map(
                    (a) => `
                  <button type="button" class="btn ${a.level === 'critical' ? 'btn-danger-soft' : 'btn-secondary'} btn-sm" data-ana-proj="${escapeHtml(a.project.id)}">
                    ${escapeHtml(a.project.houseNumber)} (${a.utilizationPct}% — ${a.level === 'critical' ? `Over by ${formatPKR(a.overAmount)}` : 'Near Limit'})
                  </button>
                `
                  )
                  .join('')}
              </div>
            </div>`
          : ''
      }

      <!-- Time Window & Payables KPIs -->
      <div class="kpi-grid">
        <div class="kpi-card">
          <div class="kpi-label">${escapeHtml(t('dailySpend'))}</div>
          <div class="kpi-value num">${escapeHtml(formatPKR(portfolio.dailySpend))}</div>
        </div>
        <div class="kpi-card tone-teal">
          <div class="kpi-label">${escapeHtml(t('weeklySpend'))}</div>
          <div class="kpi-value num">${escapeHtml(formatPKR(portfolio.weeklySpend))}</div>
        </div>
        <div class="kpi-card tone-navy">
          <div class="kpi-label">${escapeHtml(t('monthlySpend'))}</div>
          <div class="kpi-value num">${escapeHtml(formatPKR(portfolio.monthlySpend))}</div>
        </div>
        <div class="kpi-card tone-warning">
          <div class="kpi-label">${escapeHtml(t('outstandingPayables'))}</div>
          <div class="kpi-value num">${escapeHtml(formatPKR(portfolio.outstandingPayables))}</div>
        </div>
      </div>

      <!-- Charts Row -->
      <div class="grid-2-col">
        <div class="card">
          <div class="card-header">
            <h2 class="card-title">${icon('analytics', 18)} ${escapeHtml(t('monthlyTrends'))}</h2>
          </div>
          <div class="card-body">
            <div class="chart-canvas-wrap"><canvas id="ana-monthly-chart"></canvas></div>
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
            <div class="chart-canvas-wrap"><canvas id="ana-donut-chart"></canvas></div>
            <div class="chart-legend">
              <span class="legend-item"><span class="legend-swatch" style="background:#2563EB;"></span> ${escapeHtml(t('materials'))}</span>
              <span class="legend-item"><span class="legend-swatch" style="background:#0D9488;"></span> ${escapeHtml(t('labour'))}</span>
              <span class="legend-item"><span class="legend-swatch" style="background:#F59E0B;"></span> ${escapeHtml(t('expenses'))}</span>
              <span class="legend-item"><span class="legend-swatch" style="background:#7C3AED;"></span> ${escapeHtml(t('fees'))}</span>
            </div>
          </div>
        </div>
      </div>

      <!-- Multi-Project Comparison Controls & Chart -->
      <div class="card">
        <div class="card-header">
          <h2 class="card-title">${icon('projects', 18)} ${escapeHtml(t('compareProjects'))}</h2>
          ${selectedCompareIds.length ? `<button type="button" class="btn btn-secondary btn-sm" id="ana-clear-cmp">Show All Active</button>` : ''}
        </div>
        <div class="card-body">
          ${
            allPortfolio.projectSummaries.length > 1
              ? `<div style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:14px;">
                  ${allPortfolio.projectSummaries
                    .map((pf) => {
                      const checked = selectedCompareIds.includes(pf.project.id);
                      return `
                        <label class="badge ${checked ? 'badge-blue' : 'badge-neutral'}" style="cursor:pointer;display:inline-flex;align-items:center;gap:6px;padding:6px 10px;">
                          <input type="checkbox" class="ana-cmp-chk" value="${escapeHtml(pf.project.id)}" ${checked ? 'checked' : ''} />
                          ${escapeHtml(pf.project.houseNumber)} · ${escapeHtml(pf.project.name)}
                        </label>
                      `;
                    })
                    .join('')}
                </div>`
              : ''
          }
          <div class="chart-canvas-wrap"><canvas id="ana-compare-chart"></canvas></div>
          <div class="chart-legend">
            <span class="legend-item"><span class="legend-swatch" style="background:rgba(148,163,184,0.45);"></span> ${escapeHtml(t('estimatedBudget'))}</span>
            <span class="legend-item"><span class="legend-swatch" style="background:#2563EB;"></span> ${escapeHtml(t('totalExpenditure'))}</span>
            <span class="legend-item"><span class="legend-swatch" style="background:#EF4444;"></span> ${escapeHtml(t('overBudget'))}</span>
          </div>
        </div>
      </div>

      <!-- Category Breakdown Cards -->
      <div class="grid-2-col">
        <div class="card">
          <div class="card-header">
            <h2 class="card-title">${icon('materials', 18)} ${escapeHtml(t('materialExpenses'))} — ${escapeHtml(t('categoryBreakdown'))}</h2>
          </div>
          <div class="card-body">
            ${
              matCategoriesSorted.length
                ? matCategoriesSorted.map(([cat, val]) => {
                    const pct = portfolio.materialExpenses > 0 ? Math.round((val / portfolio.materialExpenses) * 100) : 0;
                    return `
                      <div style="margin-bottom:12px;">
                        <div style="display:flex;justify-content:space-between;font-size:0.84rem;margin-bottom:4px;">
                          <span class="fw-600">${escapeHtml(resolveConfigLabel(state, 'materialCategories', cat, t))}</span>
                          <span class="num fw-700">${escapeHtml(formatPKR(val))} (${pct}%)</span>
                        </div>
                        <div class="progress-track"><div class="progress-fill" style="width:${pct}%;"></div></div>
                      </div>
                    `;
                  }).join('')
                : `<p class="text-muted fs-sm">${escapeHtml(t('noRecords'))}</p>`
            }
          </div>
        </div>

        <div class="card">
          <div class="card-header">
            <h2 class="card-title">${icon('expenses', 18)} ${escapeHtml(t('otherExpenses'))} — ${escapeHtml(t('categoryBreakdown'))}</h2>
          </div>
          <div class="card-body">
            ${
              expCategoriesSorted.length
                ? expCategoriesSorted.map(([cat, val]) => {
                    const pct = portfolio.otherExpenses > 0 ? Math.round((val / portfolio.otherExpenses) * 100) : 0;
                    return `
                      <div style="margin-bottom:12px;">
                        <div style="display:flex;justify-content:space-between;font-size:0.84rem;margin-bottom:4px;">
                          <span class="fw-600">${escapeHtml(resolveConfigLabel(state, 'expenseCategories', cat, t))}</span>
                          <span class="num fw-700">${escapeHtml(formatPKR(val))} (${pct}%)</span>
                        </div>
                        <div class="progress-track"><div class="progress-fill warn" style="width:${pct}%;"></div></div>
                      </div>
                    `;
                  }).join('')
                : `<p class="text-muted fs-sm">${escapeHtml(t('noRecords'))}</p>`
            }
          </div>
        </div>
      </div>

      <!-- Fees & Approvals Breakdown Cards -->
      <div class="grid-2-col">
        <div class="card">
          <div class="card-header">
            <h2 class="card-title">${icon('fees', 18)} ${escapeHtml(t('feesExpenses'))} — ${escapeHtml(t('feeCategory'))}</h2>
            <span class="badge badge-neutral">${escapeHtml(formatPKR(portfolio.feesExpenses))}</span>
          </div>
          <div class="card-body">
            ${
              feeCategoriesSorted.length
                ? feeCategoriesSorted.map(([cat, val]) => {
                    const pct = portfolio.feesExpenses > 0 ? Math.round((val / portfolio.feesExpenses) * 100) : 0;
                    return `
                      <div style="margin-bottom:12px;">
                        <div style="display:flex;justify-content:space-between;font-size:0.84rem;margin-bottom:4px;">
                          <span class="fw-600">${escapeHtml(resolveConfigLabel(state, 'feeCategories', cat, t))}</span>
                          <span class="num fw-700">${escapeHtml(formatPKR(val))} (${pct}%)</span>
                        </div>
                        <div class="progress-track"><div class="progress-fill" style="width:${pct}%;background:#7C3AED;"></div></div>
                      </div>
                    `;
                  }).join('')
                : `<p class="text-muted fs-sm">${escapeHtml(t('noRecords'))}</p>`
            }
          </div>
        </div>

        <div class="card">
          <div class="card-header">
            <h2 class="card-title">${icon('landmark', 18)} ${escapeHtml(t('feesExpenses'))} — ${escapeHtml(t('feeAuthority'))}</h2>
            <span class="badge badge-teal">${escapeHtml(t('refundableDepositsTotal'))}: ${escapeHtml(formatPKR(portfolio.refundableDeposits, { compact: true }))}</span>
          </div>
          <div class="card-body">
            ${
              feeAuthoritiesSorted.length
                ? feeAuthoritiesSorted.map(([auth, val]) => {
                    const pct = portfolio.feesExpenses > 0 ? Math.round((val / portfolio.feesExpenses) * 100) : 0;
                    const authLabel = resolveConfigLabel(state, 'feeAuthorities', auth, t);
                    return `
                      <div style="margin-bottom:12px;">
                        <div style="display:flex;justify-content:space-between;font-size:0.84rem;margin-bottom:4px;">
                          <span class="fw-600">${escapeHtml(authLabel)}</span>
                          <span class="num fw-700">${escapeHtml(formatPKR(val))} (${pct}%)</span>
                        </div>
                        <div class="progress-track"><div class="progress-fill" style="width:${pct}%;background:#6366F1;"></div></div>
                      </div>
                    `;
                  }).join('')
                : `<p class="text-muted fs-sm">${escapeHtml(t('noRecords'))}</p>`
            }
          </div>
        </div>
      </div>

      <!-- Project Comparison Ledger Table -->
      <div class="card">
        <div class="card-header">
          <h2 class="card-title">${icon('wallet', 18)} ${escapeHtml(t('projectComparison'))} (${activeSelection.length})</h2>
        </div>
        <div class="table-container" style="border:none;border-radius:0;">
          <table class="data-table">
            <thead>
              <tr>
                <th>${escapeHtml(t('houseNumber'))}</th>
                <th>${escapeHtml(t('projectName'))}</th>
                <th class="num">${escapeHtml(t('estimatedBudget'))}</th>
                <th class="num">${escapeHtml(t('materialExpenses'))}</th>
                <th class="num">${escapeHtml(t('labourPayments'))}</th>
                <th class="num">${escapeHtml(t('otherExpenses'))}</th>
                <th class="num">${escapeHtml(t('feesExpenses'))}</th>
                <th class="num">${escapeHtml(t('totalExpenditure'))}</th>
                <th class="num">${escapeHtml(t('remainingBudget'))}</th>
                <th class="num">Used %</th>
              </tr>
            </thead>
            <tbody>
              ${
                activeSelection.length
                  ? activeSelection.map((pf) => `
                    <tr style="cursor:pointer;" data-ana-proj="${escapeHtml(pf.project.id)}">
                      <td class="fw-700">${escapeHtml(pf.project.houseNumber)}</td>
                      <td>${escapeHtml(pf.project.name)}</td>
                      <td class="num">${escapeHtml(formatPKR(pf.estimatedBudget))}</td>
                      <td class="num">${escapeHtml(formatPKR(pf.materialTotal))}</td>
                      <td class="num">${escapeHtml(formatPKR(pf.labourCost))}</td>
                      <td class="num">${escapeHtml(formatPKR(pf.dailyExpenseTotal))}</td>
                      <td class="num">${escapeHtml(formatPKR(pf.feesTotal))}</td>
                      <td class="num fw-700">${escapeHtml(formatPKR(pf.totalExpenditure))}</td>
                      <td class="num fw-700 ${pf.remainingBudget < 0 ? 'text-danger' : 'text-success'}">${escapeHtml(formatPKR(pf.remainingBudget))}</td>
                      <td class="num"><span class="badge ${pf.utilizationPct >= 100 ? 'badge-danger' : pf.utilizationPct >= thresholdPct ? 'badge-warning' : 'badge-success'}">${pf.utilizationPct}%</span></td>
                    </tr>
                  `).join('')
                  : `<tr><td colspan="10" class="text-muted" style="text-align:center;padding:24px;">${escapeHtml(t('noRecords'))}</td></tr>`
              }
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `;

  container.querySelector('#ana-proj-filter').addEventListener('change', (e) => {
    analyticsProjectFilter = e.target.value;
    renderAnalyticsPage(container, ctx);
  });
  container.querySelector('#ana-open-reports').addEventListener('click', () => navigate('reports'));
  container.querySelector('#ana-clear-cmp')?.addEventListener('click', () => {
    selectedCompareIds = [];
    renderAnalyticsPage(container, ctx);
  });
  container.querySelectorAll('.ana-cmp-chk').forEach((chk) => {
    chk.addEventListener('change', () => {
      selectedCompareIds = Array.from(container.querySelectorAll('.ana-cmp-chk:checked')).map((el) => el.value);
      renderAnalyticsPage(container, ctx);
    });
  });
  container.querySelector('#ana-print-compare')?.addEventListener('click', () => {
    printStructuredSheet({
      title: 'Project Budget Comparison Report',
      subtitle: `${activeSelection.length} Project(s) Compared`,
      tableHeaders: ['House #', 'Project', 'Budget', 'Materials', 'Labour', 'Expenses', 'Fees & Docs', 'Total Spend', 'Remaining', 'Used %'],
      tableRows: activeSelection.map((pf) => [
        pf.project.houseNumber,
        pf.project.name,
        formatPKR(pf.estimatedBudget),
        formatPKR(pf.materialTotal),
        formatPKR(pf.labourCost),
        formatPKR(pf.dailyExpenseTotal),
        formatPKR(pf.feesTotal),
        formatPKR(pf.totalExpenditure),
        formatPKR(pf.remainingBudget),
        `${pf.utilizationPct}%`,
      ]),
    });
  });
  container.querySelectorAll('[data-ana-proj]').forEach((row) => {
    row.addEventListener('click', () => navigate('project-detail', { id: row.dataset.anaProj }));
  });

  requestAnimationFrame(() => {
    renderMonthlyBarChart(container.querySelector('#ana-monthly-chart'), portfolio.monthlySeries);
    renderDonutChart(
      container.querySelector('#ana-donut-chart'),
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
    renderProjectComparisonChart(container.querySelector('#ana-compare-chart'), activeSelection, {
      emptyLabel: t('noRecords'),
      maxLabel: t('total'),
    });
  });
}
