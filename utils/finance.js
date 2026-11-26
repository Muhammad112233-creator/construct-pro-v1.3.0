/* ==========================================================================
   CONSTRUCT PRO — Centralized Financial & Analytics Calculation Engine
   Zero double-counting, single source of truth across Dashboard, Cards & Reports.
   ========================================================================== */

import { roundMoney, todayISO } from './formatters.js';

export function computeWorkerFinance(worker, payments = []) {
  const workerPayments = payments.filter((p) => p.workerId === worker.id);

  let wageEarned = 0;
  if (worker.wageType === 'monthly') {
    wageEarned = roundMoney(((Number(worker.monthlyWage || 0)) / 30) * Number(worker.workingDays || 0));
  } else if (worker.wageType === 'contract') {
    wageEarned = roundMoney(Number(worker.contractAmount || 0));
  } else {
    wageEarned = roundMoney(Number(worker.dailyWage || 0) * Number(worker.workingDays || 0));
  }

  let advancePaid = 0;
  let wagePaid = 0;
  let additionalPayments = 0;

  for (const p of workerPayments) {
    const amt = roundMoney(p.amount || 0);
    if (p.paymentType === 'advance') {
      advancePaid = roundMoney(advancePaid + amt);
    } else if (p.paymentType === 'bonus') {
      additionalPayments = roundMoney(additionalPayments + amt);
    } else {
      wagePaid = roundMoney(wagePaid + amt);
    }
  }

  const totalEarned = wageEarned;
  const totalLabourCost = roundMoney(totalEarned + additionalPayments);
  const paymentsCredited = roundMoney(advancePaid + wagePaid);
  const totalPaid = roundMoney(paymentsCredited + additionalPayments);
  const outstandingBalance = roundMoney(totalEarned - paymentsCredited);

  // Project incurred cost captures accrued cost without double-counting advances
  const incurredProjectCost = Math.max(totalLabourCost, totalPaid);

  return {
    worker,
    payments: workerPayments,
    wageEarned,
    totalEarned,
    additionalPayments,
    totalLabourCost,
    advancePaid,
    wagePaid,
    paymentsCredited,
    totalPaid,
    outstandingBalance,
    incurredProjectCost,
  };
}

export function computeFeeFinance(fee, projectFeePayments = []) {
  const totalAmount = roundMoney(fee.amount || 0);
  const matchingPayments = projectFeePayments.filter(
    (fp) => fp.feeId === fee.id && fp.projectId === fee.projectId
  );
  let paidAmount = 0;
  if (matchingPayments.length > 0) {
    paidAmount = roundMoney(matchingPayments.reduce((s, fp) => roundMoney(s + roundMoney(fp.amount || 0)), 0));
  } else if (fee.paymentStatus === 'paid') {
    paidAmount = totalAmount;
  } else {
    paidAmount = roundMoney(fee.paidAmount || 0);
  }
  const cappedPaid = Math.min(totalAmount, Math.max(0, paidAmount));
  const remainingBalance = Math.max(0, roundMoney(totalAmount - cappedPaid));
  const paymentStatus = totalAmount > 0 && cappedPaid >= totalAmount ? 'paid' : cappedPaid > 0 ? 'partial' : 'pending';
  return {
    totalAmount,
    paidAmount: cappedPaid,
    remainingBalance,
    paymentStatus,
    paymentCount: matchingPayments.length,
    payments: matchingPayments,
  };
}

export function computeProjectFinance(project, state) {
  const materials = (state.materials || []).filter((m) => m.projectId === project.id);
  const workers = (state.labour || []).filter((w) => w.projectId === project.id);
  const payments = (state.payments || []).filter((p) => p.projectId === project.id);
  const expenses = (state.expenses || []).filter((e) => e.projectId === project.id);
  const fees = (state.fees || []).filter((f) => f.projectId === project.id);
  const feePayments = (state.fee_payments || []).filter((fp) => fp.projectId === project.id);

  let materialTotal = 0;
  let materialPaid = 0;
  for (const m of materials) {
    const total = roundMoney(m.totalPrice ?? Number(m.quantity || 0) * Number(m.unitPrice || 0));
    materialTotal = roundMoney(materialTotal + total);
    if (m.paymentStatus === 'paid') {
      materialPaid = roundMoney(materialPaid + total);
    } else if (m.paymentStatus === 'partial') {
      materialPaid = roundMoney(materialPaid + Math.min(total, roundMoney(m.paidAmount || 0)));
    }
  }
  const materialOutstanding = roundMoney(materialTotal - materialPaid);

  const workerSummaries = workers.map((w) => computeWorkerFinance(w, payments));
  // Guard orphan payments in case any exist
  const workerIds = new Set(workers.map((w) => w.id));
  const orphanPayments = payments.filter((p) => !workerIds.has(p.workerId));
  const orphanTotal = orphanPayments.reduce((sum, p) => roundMoney(sum + roundMoney(p.amount)), 0);

  const labourIncurredCost = roundMoney(
    workerSummaries.reduce((sum, ws) => roundMoney(sum + ws.incurredProjectCost), 0) + orphanTotal
  );
  const labourCashPaid = roundMoney(
    payments.reduce((sum, p) => roundMoney(sum + roundMoney(p.amount)), 0)
  );
  const labourOutstanding = roundMoney(
    workerSummaries.reduce((sum, ws) => roundMoney(sum + Math.max(0, ws.outstandingBalance)), 0)
  );

  const dailyExpenseTotal = roundMoney(
    expenses.reduce((sum, e) => roundMoney(sum + roundMoney(e.amount)), 0)
  );

  // Strictly project-isolated Fees, Approvals & Documentation Expenses
  let feesTotal = 0;
  let feesPaid = 0;
  let feesRemaining = 0;
  let refundableDeposits = 0;
  let refundedDeposits = 0;
  const feeFinances = [];
  for (const f of fees) {
    const ff = computeFeeFinance(f, feePayments);
    feesTotal = roundMoney(feesTotal + ff.totalAmount);
    feesPaid = roundMoney(feesPaid + ff.paidAmount);
    feesRemaining = roundMoney(feesRemaining + ff.remainingBalance);
    if (f.depositType === 'refundable') {
      refundableDeposits = roundMoney(refundableDeposits + (ff.paidAmount > 0 ? ff.paidAmount : ff.totalAmount));
    } else if (f.depositType === 'refunded') {
      refundedDeposits = roundMoney(refundedDeposits + roundMoney(f.refundAmount || ff.paidAmount || ff.totalAmount));
    }
    feeFinances.push({ fee: f, ...ff });
  }

  const totalExpenditure = roundMoney(materialTotal + labourIncurredCost + dailyExpenseTotal + feesTotal);
  const estimatedBudget = roundMoney(project.estimatedBudget || 0);
  const remainingBudget = roundMoney(estimatedBudget - totalExpenditure);
  const utilizationPct = estimatedBudget > 0
    ? Math.round((totalExpenditure / estimatedBudget) * 1000) / 10
    : 0;
  const totalOutstandingPayables = roundMoney(materialOutstanding + labourOutstanding + feesRemaining);

  return {
    project,
    materials,
    workers,
    workerSummaries,
    payments,
    expenses,
    fees,
    feePayments,
    feeFinances,
    materialTotal,
    materialPaid,
    materialOutstanding,
    labourCost: labourIncurredCost,
    labourCashPaid,
    labourOutstanding,
    dailyExpenseTotal,
    feesTotal,
    feesPaid,
    feesRemaining,
    refundableDeposits,
    refundedDeposits,
    totalExpenditure,
    estimatedBudget,
    remainingBudget,
    utilizationPct,
    totalOutstandingPayables,
  };
}

export function computePortfolioFinance(state, { includeArchived = false } = {}) {
  const allProjects = state.projects || [];
  const visibleProjects = includeArchived
    ? allProjects
    : allProjects.filter((p) => p.status !== 'archived');

  const projectSummaries = visibleProjects.map((p) => computeProjectFinance(p, state));
  const allProjectSummaries = allProjects.map((p) => computeProjectFinance(p, state));

  let totalBudget = 0;
  let totalExpenditure = 0;
  let materialExpenses = 0;
  let labourExpenses = 0;
  let labourCashPaid = 0;
  let otherExpenses = 0;
  let feesExpenses = 0;
  let feesPaid = 0;
  let feesPending = 0;
  let refundableDeposits = 0;
  let refundedDeposits = 0;
  let outstandingPayables = 0;

  for (const pf of projectSummaries) {
    totalBudget = roundMoney(totalBudget + pf.estimatedBudget);
    totalExpenditure = roundMoney(totalExpenditure + pf.totalExpenditure);
    materialExpenses = roundMoney(materialExpenses + pf.materialTotal);
    labourExpenses = roundMoney(labourExpenses + pf.labourCost);
    labourCashPaid = roundMoney(labourCashPaid + pf.labourCashPaid);
    otherExpenses = roundMoney(otherExpenses + pf.dailyExpenseTotal);
    feesExpenses = roundMoney(feesExpenses + pf.feesTotal);
    feesPaid = roundMoney(feesPaid + pf.feesPaid);
    feesPending = roundMoney(feesPending + pf.feesRemaining);
    refundableDeposits = roundMoney(refundableDeposits + pf.refundableDeposits);
    refundedDeposits = roundMoney(refundedDeposits + pf.refundedDeposits);
    outstandingPayables = roundMoney(outstandingPayables + pf.totalOutstandingPayables);
  }

  const remainingBudgets = roundMoney(totalBudget - totalExpenditure);
  const totalProjectsCount = allProjects.length;
  const activeProjectsCount = allProjects.filter((p) => p.status === 'active').length;
  const completedProjectsCount = allProjects.filter((p) => p.status === 'completed').length;
  const archivedProjectsCount = allProjects.filter((p) => p.status === 'archived').length;

  // Time-window spend calculations (Cash + Billed transactions across non-archived projects)
  const activeProjIds = new Set(visibleProjects.map((p) => p.id));
  const today = todayISO();
  const weekAgoDate = new Date();
  weekAgoDate.setDate(weekAgoDate.getDate() - 6);
  const weekStartISO = `${weekAgoDate.getFullYear()}-${String(weekAgoDate.getMonth() + 1).padStart(2, '0')}-${String(weekAgoDate.getDate()).padStart(2, '0')}`;
  const currentMonth = today.slice(0, 7);

  let dailySpend = 0;
  let weeklySpend = 0;
  let monthlySpend = 0;

  const monthlyMap = new Map();
  const addMonthBucket = (isoDate, type, amt) => {
    if (!isoDate || isoDate.length < 7) return;
    const ym = isoDate.slice(0, 7);
    if (!monthlyMap.has(ym)) {
      monthlyMap.set(ym, { month: ym, materials: 0, labour: 0, expenses: 0, fees: 0, total: 0 });
    }
    const bucket = monthlyMap.get(ym);
    bucket[type] = roundMoney(bucket[type] + amt);
    bucket.total = roundMoney(bucket.total + amt);

    if (isoDate === today) dailySpend = roundMoney(dailySpend + amt);
    if (isoDate >= weekStartISO && isoDate <= today) weeklySpend = roundMoney(weeklySpend + amt);
    if (ym === currentMonth) monthlySpend = roundMoney(monthlySpend + amt);
  };

  for (const m of state.materials || []) {
    if (!activeProjIds.has(m.projectId)) continue;
    addMonthBucket(m.purchaseDate, 'materials', roundMoney(m.totalPrice));
  }
  for (const p of state.payments || []) {
    if (!activeProjIds.has(p.projectId)) continue;
    addMonthBucket(p.paymentDate, 'labour', roundMoney(p.amount));
  }
  for (const e of state.expenses || []) {
    if (!activeProjIds.has(e.projectId)) continue;
    addMonthBucket(e.date, 'expenses', roundMoney(e.amount));
  }
  for (const f of state.fees || []) {
    if (!activeProjIds.has(f.projectId)) continue;
    addMonthBucket(f.paymentDate, 'fees', roundMoney(f.amount));
  }

  // Ensure last 6 calendar months appear smoothly even if empty
  const now = new Date();
  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    if (!monthlyMap.has(ym)) {
      monthlyMap.set(ym, { month: ym, materials: 0, labour: 0, expenses: 0, fees: 0, total: 0 });
    }
  }

  const monthlySeries = Array.from(monthlyMap.values())
    .sort((a, b) => a.month.localeCompare(b.month))
    .slice(-12);

  return {
    totalProjectsCount,
    activeProjectsCount,
    completedProjectsCount,
    archivedProjectsCount,
    totalBudget,
    totalExpenditure,
    materialExpenses,
    labourExpenses,
    labourCashPaid,
    otherExpenses,
    feesExpenses,
    feesPaid,
    feesPending,
    refundableDeposits,
    refundedDeposits,
    remainingBudgets,
    outstandingPayables,
    dailySpend,
    weeklySpend,
    monthlySpend,
    monthlySeries,
    projectSummaries,
    allProjectSummaries,
  };
}

export function buildUnifiedTransactions(state, { projectId = null, fromDate = '', toDate = '' } = {}) {
  const projectMap = new Map((state.projects || []).map((p) => [p.id, p]));
  const workerMap = new Map((state.labour || []).map((w) => [w.id, w]));
  const rows = [];

  for (const m of state.materials || []) {
    if (projectId && m.projectId !== projectId) continue;
    if (fromDate && m.purchaseDate < fromDate) continue;
    if (toDate && m.purchaseDate > toDate) continue;
    const proj = projectMap.get(m.projectId);
    rows.push({
      id: m.id,
      type: 'material',
      date: m.purchaseDate,
      createdAt: m.createdAt,
      projectId: m.projectId,
      projectLabel: proj ? `${proj.houseNumber} · ${proj.name}` : '—',
      title: m.name,
      sublabel: m.supplier || m.category,
      category: m.category,
      amount: roundMoney(m.totalPrice),
      attachmentId: m.attachmentId || null,
      raw: m,
    });
  }

  for (const p of state.payments || []) {
    if (projectId && p.projectId !== projectId) continue;
    if (fromDate && p.paymentDate < fromDate) continue;
    if (toDate && p.paymentDate > toDate) continue;
    const proj = projectMap.get(p.projectId);
    const worker = workerMap.get(p.workerId);
    rows.push({
      id: p.id,
      type: 'labour',
      date: p.paymentDate,
      createdAt: p.createdAt,
      projectId: p.projectId,
      projectLabel: proj ? `${proj.houseNumber} · ${proj.name}` : '—',
      title: worker ? `${worker.name} (${worker.designation})` : 'Worker Payment',
      sublabel: p.description || p.paymentType,
      category: p.paymentType,
      amount: roundMoney(p.amount),
      attachmentId: p.attachmentId || null,
      raw: p,
    });
  }

  for (const e of state.expenses || []) {
    if (projectId && e.projectId !== projectId) continue;
    if (fromDate && e.date < fromDate) continue;
    if (toDate && e.date > toDate) continue;
    const proj = projectMap.get(e.projectId);
    rows.push({
      id: e.id,
      type: 'expense',
      date: e.date,
      createdAt: e.createdAt,
      projectId: e.projectId,
      projectLabel: proj ? `${proj.houseNumber} · ${proj.name}` : '—',
      title: e.description,
      sublabel: e.category,
      category: e.category,
      amount: roundMoney(e.amount),
      attachmentId: e.attachmentId || null,
      raw: e,
    });
  }

  for (const f of state.fees || []) {
    if (projectId && f.projectId !== projectId) continue;
    if (fromDate && f.paymentDate < fromDate) continue;
    if (toDate && f.paymentDate > toDate) continue;
    const proj = projectMap.get(f.projectId);
    const ff = computeFeeFinance(f, (state.fee_payments || []).filter((fp) => fp.projectId === f.projectId));
    rows.push({
      id: f.id,
      type: 'fee',
      date: f.paymentDate,
      createdAt: f.createdAt,
      projectId: f.projectId,
      projectLabel: proj ? `${proj.houseNumber} · ${proj.name}` : '—',
      title: f.description,
      sublabel: `${f.authority === 'other' && f.customAuthorityName ? f.customAuthorityName : f.authority}${f.challanNumber ? ` · #${f.challanNumber}` : ''}`,
      category: f.category,
      amount: roundMoney(f.amount),
      paidAmount: ff.paidAmount,
      remainingBalance: ff.remainingBalance,
      paymentStatus: ff.paymentStatus,
      attachmentId: f.attachmentId || f.attachmentIds?.[0] || null,
      attachmentIds: f.attachmentIds || (f.attachmentId ? [f.attachmentId] : []),
      raw: f,
    });
  }

  rows.sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.createdAt || '').localeCompare(a.createdAt || ''));
  return rows;
}

export function computeSupplierFinance(supplier, state) {
  const materials = (state.materials || []).filter((m) => m.supplierId === supplier.id);
  const bills = (state.supplier_bills || []).filter((b) => b.supplierId === supplier.id);
  const payments = (state.supplier_payments || []).filter((p) => p.supplierId === supplier.id);

  let materialTotal = 0;
  let materialPaid = 0;
  for (const m of materials) {
    const t = roundMoney(m.totalPrice);
    materialTotal = roundMoney(materialTotal + t);
    if (m.paymentStatus === 'paid') materialPaid = roundMoney(materialPaid + t);
    else if (m.paymentStatus === 'partial') materialPaid = roundMoney(materialPaid + Math.min(t, roundMoney(m.paidAmount || 0)));
  }

  let billsTotal = 0;
  let billsInitialPaid = 0;
  for (const b of bills) {
    const t = roundMoney(b.totalAmount);
    billsTotal = roundMoney(billsTotal + t);
    if (b.paymentStatus === 'paid') billsInitialPaid = roundMoney(billsInitialPaid + t);
    else if (b.paymentStatus === 'partial') billsInitialPaid = roundMoney(billsInitialPaid + Math.min(t, roundMoney(b.paidAmount || 0)));
  }

  const directPaymentsTotal = roundMoney(payments.reduce((s, p) => roundMoney(s + roundMoney(p.amount)), 0));
  const totalBilled = roundMoney(materialTotal + billsTotal);
  const totalPaid = roundMoney(materialPaid + billsInitialPaid + directPaymentsTotal);
  const outstandingBalance = roundMoney(totalBilled - totalPaid);

  return {
    supplier,
    materials,
    bills,
    payments,
    materialTotal,
    billsTotal,
    totalBilled,
    totalPaid,
    outstandingBalance,
  };
}

export function computeBudgetAlerts(state, thresholdPct = 85) {
  const th = Math.max(10, Math.min(100, Number(thresholdPct || state?.settings?.budgetAlertThresholdPct || 85)));
  const alerts = [];
  for (const p of state.projects || []) {
    if (p.status === 'archived') continue;
    const pf = computeProjectFinance(p, state);
    if (pf.estimatedBudget <= 0) continue;
    if (pf.utilizationPct >= 100) {
      alerts.push({
        project: p,
        pf,
        level: 'critical',
        utilizationPct: pf.utilizationPct,
        overAmount: roundMoney(pf.totalExpenditure - pf.estimatedBudget),
      });
    } else if (pf.utilizationPct >= th) {
      alerts.push({
        project: p,
        pf,
        level: 'warning',
        utilizationPct: pf.utilizationPct,
        overAmount: 0,
      });
    }
  }
  return alerts.sort((a, b) => b.utilizationPct - a.utilizationPct);
}

export function computeReminderAlerts(state) {
  const today = todayISO();
  const soonDateObj = new Date();
  soonDateObj.setDate(soonDateObj.getDate() + 7);
  const soonISO = `${soonDateObj.getFullYear()}-${String(soonDateObj.getMonth() + 1).padStart(2, '0')}-${String(soonDateObj.getDate()).padStart(2, '0')}`;

  const pending = (state.reminders || []).filter((r) => r.status !== 'done');
  const overdue = pending.filter((r) => r.dueDate && r.dueDate < today);
  const dueSoon = pending.filter((r) => r.dueDate && r.dueDate >= today && r.dueDate <= soonISO);
  return { pending, overdue, dueSoon, activeAlertCount: overdue.length + dueSoon.length };
}

