/* ==========================================================================
   CONSTRUCT PRO — Report Data Builder, 8 Period Filters & Category/Item Engine
   ========================================================================== */

import { computePortfolioFinance, computeProjectFinance, computeWorkerFinance, computeFeeFinance } from '../utils/finance.js';
import { formatDate, roundMoney, todayISO } from '../utils/formatters.js';

function shiftDateISO(daysDelta) {
  const d = new Date();
  d.setDate(d.getDate() + daysDelta);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function resolveReportPeriod(preset, customFrom = '', customTo = '') {
  const today = todayISO();
  const now = new Date();

  if (preset === 'today') {
    return { fromDate: today, toDate: today, label: formatDate(today) };
  }

  if (preset === 'yesterday') {
    const yest = shiftDateISO(-1);
    return { fromDate: yest, toDate: yest, label: formatDate(yest) };
  }

  if (preset === 'last7' || preset === 'week') {
    const from = shiftDateISO(-6);
    return { fromDate: from, toDate: today, label: `${formatDate(from)} – ${formatDate(today)}` };
  }

  if (preset === 'last30') {
    const from = shiftDateISO(-29);
    return { fromDate: from, toDate: today, label: `${formatDate(from)} – ${formatDate(today)}` };
  }

  if (preset === 'month') {
    const from = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
    return { fromDate: from, toDate: today, label: `${formatDate(from)} – ${formatDate(today)}` };
  }

  if (preset === 'prev_month') {
    const prevStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const prevEnd = new Date(now.getFullYear(), now.getMonth(), 0);
    const from = `${prevStart.getFullYear()}-${String(prevStart.getMonth() + 1).padStart(2, '0')}-01`;
    const to = `${prevEnd.getFullYear()}-${String(prevEnd.getMonth() + 1).padStart(2, '0')}-${String(prevEnd.getDate()).padStart(2, '0')}`;
    return { fromDate: from, toDate: to, label: `${formatDate(from)} – ${formatDate(to)}` };
  }

  if (preset === 'custom') {
    return {
      fromDate: customFrom || '',
      toDate: customTo || '',
      label: `${customFrom ? formatDate(customFrom) : 'Start'} – ${customTo ? formatDate(customTo) : 'Present'}`,
    };
  }

  return { fromDate: '', toDate: '', label: 'Entire Project History' };
}

export function buildReportDataset(
  state,
  {
    projectId = 'all',
    period = 'all',
    fromDate = '',
    toDate = '',
    scope = 'complete', // 'complete' | 'materials' | 'labour' | 'expenses' | 'fees' | 'project_record'
    includeClientContact = true,
    materialCategories = null, // optional Set/Array
    expenseCategories = null, // optional Set/Array
    feeCategories = null, // optional Set/Array
    feeAuthorities = null, // optional Set/Array
    selectedIds = null, // optional { materials?: Set, payments?: Set, expenses?: Set, fees?: Set }
    t,
  }
) {
  const { fromDate: start, toDate: end, label: periodLabel } = resolveReportPeriod(period, fromDate, toDate);
  const allProjects = state.projects || [];
  if (!allProjects.length) return null;

  const isPortfolio = projectId === 'all';
  const targetProjects = isPortfolio
    ? allProjects
    : [allProjects.find((p) => p.id === projectId) || allProjects[0]];

  const targetProjectIds = new Set(targetProjects.map((p) => p.id));
  const primaryProject = targetProjects[0];
  const projectMap = new Map(allProjects.map((p) => [p.id, p]));
  const attachmentMap = new Map((state.attachments || []).map((a) => [a.id, a]));

  const matCatSet = materialCategories && materialCategories.length ? new Set(materialCategories) : null;
  const expCatSet = expenseCategories && expenseCategories.length ? new Set(expenseCategories) : null;
  const feeCatSet = feeCategories && feeCategories.length ? new Set(feeCategories) : null;
  const feeAuthSet = feeAuthorities && feeAuthorities.length ? new Set(feeAuthorities) : null;

  const inRange = (d) => {
    if (!d) return !start && !end;
    if (start && d < start) return false;
    if (end && d > end) return false;
    return true;
  };

  const includeMaterials = scope === 'complete' || scope === 'materials';
  const includeLabour = scope === 'complete' || scope === 'labour';
  const includeExpenses = scope === 'complete' || scope === 'expenses';
  const includeFees = scope === 'complete' || scope === 'fees';

  const materials = includeMaterials
    ? (state.materials || [])
        .filter((m) => {
          if (!targetProjectIds.has(m.projectId) || !inRange(m.purchaseDate)) return false;
          if (matCatSet && !matCatSet.has(m.category)) return false;
          if (selectedIds?.materials && !selectedIds.materials.has(m.id)) return false;
          return true;
        })
        .sort((a, b) => (a.purchaseDate || '').localeCompare(b.purchaseDate || ''))
    : [];

  const workers = includeLabour
    ? (state.labour || []).filter((w) => targetProjectIds.has(w.projectId))
    : [];
  const workerMap = new Map((state.labour || []).map((w) => [w.id, w]));

  const allScopedPayments = includeLabour
    ? (state.payments || []).filter((p) => targetProjectIds.has(p.projectId))
    : [];

  const payments = includeLabour
    ? allScopedPayments
        .filter((p) => {
          if (!inRange(p.paymentDate)) return false;
          if (selectedIds?.payments && !selectedIds.payments.has(p.id)) return false;
          return true;
        })
        .sort((a, b) => (a.paymentDate || '').localeCompare(b.paymentDate || ''))
    : [];

  const expenses = includeExpenses
    ? (state.expenses || [])
        .filter((e) => {
          if (!targetProjectIds.has(e.projectId) || !inRange(e.date)) return false;
          if (expCatSet && !expCatSet.has(e.category)) return false;
          if (selectedIds?.expenses && !selectedIds.expenses.has(e.id)) return false;
          return true;
        })
        .sort((a, b) => (a.date || '').localeCompare(b.date || ''))
    : [];

  const allScopedFeePayments = includeFees
    ? (state.fee_payments || []).filter((fp) => targetProjectIds.has(fp.projectId))
    : [];

  const fees = includeFees
    ? (state.fees || [])
        .filter((f) => {
          if (!targetProjectIds.has(f.projectId) || !inRange(f.paymentDate)) return false;
          if (feeCatSet && !feeCatSet.has(f.category)) return false;
          if (feeAuthSet && !feeAuthSet.has(f.authority)) return false;
          if (selectedIds?.fees && !selectedIds.fees.has(f.id)) return false;
          return true;
        })
        .sort((a, b) => (a.paymentDate || '').localeCompare(b.paymentDate || ''))
        .map((f) => {
          const fin = computeFeeFinance(f, allScopedFeePayments.filter((fp) => fp.projectId === f.projectId));
          return {
            ...f,
            paidAmount: fin.paidAmount,
            remainingBalance: fin.remainingBalance,
            paymentStatus: fin.paymentStatus,
          };
        })
    : [];

  const feePayments = includeFees
    ? allScopedFeePayments
        .filter((fp) => fees.some((f) => f.id === fp.feeId && f.projectId === fp.projectId))
        .sort((a, b) => (a.paymentDate || '').localeCompare(b.paymentDate || ''))
    : [];

  const totalMaterials = roundMoney(materials.reduce((s, m) => roundMoney(s + roundMoney(m.totalPrice)), 0));
  const totalMaterialsPaid = roundMoney(
    materials.reduce((s, m) => {
      if (m.paymentStatus === 'paid') return roundMoney(s + roundMoney(m.totalPrice));
      if (m.paymentStatus === 'partial') return roundMoney(s + roundMoney(m.paidAmount));
      return s;
    }, 0)
  );

  const workerSummaries = workers.map((w) => computeWorkerFinance(w, allScopedPayments));
  const totalPaymentsInPeriod = roundMoney(payments.reduce((s, p) => roundMoney(s + roundMoney(p.amount)), 0));
  const hasCustomLabourSelection = Boolean(selectedIds?.payments || period !== 'all');
  const totalLabourAccruedAll = roundMoney(
    workerSummaries.reduce((s, ws) => roundMoney(s + ws.incurredProjectCost), 0)
  );
  const totalLabour = !includeLabour
    ? 0
    : hasCustomLabourSelection
    ? totalPaymentsInPeriod
    : totalLabourAccruedAll;

  const totalExpenses = roundMoney(expenses.reduce((s, e) => roundMoney(s + roundMoney(e.amount)), 0));
  const totalFees = roundMoney(fees.reduce((s, f) => roundMoney(s + roundMoney(f.amount)), 0));
  const totalFeesPaid = roundMoney(fees.reduce((s, f) => roundMoney(s + roundMoney(f.paidAmount)), 0));
  const totalFeesRemaining = roundMoney(fees.reduce((s, f) => roundMoney(s + roundMoney(f.remainingBalance)), 0));
  const refundableDeposits = roundMoney(
    fees
      .filter((f) => f.depositType === 'refundable')
      .reduce((s, f) => roundMoney(s + roundMoney(f.paidAmount > 0 ? f.paidAmount : f.amount)), 0)
  );
  const refundedDeposits = roundMoney(
    fees
      .filter((f) => f.depositType === 'refunded')
      .reduce((s, f) => roundMoney(s + roundMoney(f.refundAmount || f.paidAmount || f.amount)), 0)
  );

  const grandTotal = roundMoney(totalMaterials + totalLabour + totalExpenses + totalFees);
  const estimatedBudget = roundMoney(targetProjects.reduce((s, p) => roundMoney(s + roundMoney(p.estimatedBudget || 0)), 0));
  const remainingBudget = roundMoney(estimatedBudget - grandTotal);

  const projectSummaries = targetProjects.map((proj) => computeProjectFinance(proj, state));
  const portfolioSummary = isPortfolio ? computePortfolioFinance(state, { includeArchived: true }) : null;

  const receiptRef = (attachmentId) => {
    if (!attachmentId) return '—';
    const att = attachmentMap.get(attachmentId);
    return att ? `Ref:${att.id.slice(-6)} (${att.fileName})` : `Ref:${attachmentId.slice(-6)}`;
  };
  const feeReceiptRefs = (fee) => {
    const ids = Array.from(new Set([...(fee.attachmentIds || []), ...(fee.attachmentId ? [fee.attachmentId] : [])]));
    if (!ids.length) return '—';
    return ids.map((id) => receiptRef(id)).join('; ');
  };

  return {
    generatedAt: new Date().toISOString(),
    period,
    periodLabel: period === 'all' ? (t ? t('periodAll') : 'Entire Project History') : periodLabel,
    fromDate: start,
    toDate: end,
    scope,
    isPortfolio,
    includeClientContact: Boolean(includeClientContact),
    project: isPortfolio
      ? {
          id: 'all',
          houseNumber: `${targetProjects.length} Projects`,
          name: t ? t('allProjectsPortfolio') : 'All Projects Portfolio',
          clientName: 'Multiple Clients',
          clientPhone: '',
          location: 'Portfolio Summary',
          phaseBlock: '',
          status: 'active',
          estimatedBudget,
        }
      : primaryProject,
    projects: targetProjects,
    projectMap,
    projectSummaries,
    portfolioSummary,
    attachmentMap,
    receiptRef,
    feeReceiptRefs,
    materials,
    workers,
    workerMap,
    workerSummaries,
    payments,
    expenses,
    fees,
    feePayments,
    totals: {
      totalMaterials,
      totalMaterialsPaid,
      totalLabour,
      totalPaymentsInPeriod,
      totalExpenses,
      totalFees,
      totalFeesPaid,
      totalFeesRemaining,
      refundableDeposits,
      refundedDeposits,
      grandTotal,
      estimatedBudget,
      remainingBudget,
    },
  };
}

let cachedLogoDataUrl = null;
export async function getBrandLogoDataUrl() {
  if (cachedLogoDataUrl) return cachedLogoDataUrl;
  try {
    const res = await fetch('./assets/logo/logo-mark-sm.png');
    if (!res.ok) throw new Error('Logo fetch failed');
    const blob = await res.blob();
    const dataUrl = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
    cachedLogoDataUrl = dataUrl;
    return dataUrl;
  } catch {
    return null;
  }
}
