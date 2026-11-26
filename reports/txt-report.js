/* ==========================================================================
   CONSTRUCT PRO — Structured Plain Text (.txt) Client Statement Generator
   ========================================================================== */

import { formatDate, formatDateTime, formatPKR, safeFilename } from '../utils/formatters.js';

function rule(ch = '=', len = 76) {
  return ch.repeat(len);
}

export function buildTxtReportContent(dataset, t) {
  const lines = [];
  const projLabel = (pid) => {
    const p = dataset.projectMap.get(pid);
    return p ? `${p.houseNumber}` : '—';
  };

  lines.push(rule('='));
  lines.push('CONSTRUCT PRO — CLIENT CONSTRUCTION EXPENSE STATEMENT');
  lines.push(rule('='));
  lines.push(`Generated On     : ${formatDateTime(dataset.generatedAt)}`);
  lines.push(`Reporting Period : ${dataset.periodLabel}`);
  lines.push(`Export Scope     : ${dataset.scope}`);
  lines.push(`Project / House  : ${dataset.project.houseNumber} — ${dataset.project.name}`);
  lines.push(`Client Name      : ${dataset.project.clientName}`);
  if (dataset.includeClientContact && dataset.project.clientPhone) {
    lines.push(`Client Phone     : ${dataset.project.clientPhone}`);
  }
  lines.push(`Location / Phase : ${[dataset.project.phaseBlock, dataset.project.location].filter(Boolean).join(', ') || '—'}`);
  lines.push('');

  lines.push(rule('-'));
  lines.push('FINANCIAL SUMMARY');
  lines.push(rule('-'));
  lines.push(`Materials & Supplies     : ${formatPKR(dataset.totals.totalMaterials)} (${dataset.materials.length} items)`);
  lines.push(`Labour Cost / Payments   : ${formatPKR(dataset.totals.totalLabour)} (${dataset.payments.length} payments)`);
  lines.push(`Daily Site Expenses      : ${formatPKR(dataset.totals.totalExpenses)} (${dataset.expenses.length} entries)`);
  lines.push(`Fees, Approvals & Docs   : ${formatPKR(dataset.totals.totalFees || 0)} (${(dataset.fees || []).length} fees | Paid: ${formatPKR(dataset.totals.totalFeesPaid || 0)} | Bal: ${formatPKR(dataset.totals.totalFeesRemaining || 0)})`);
  if ((dataset.totals.refundableDeposits || 0) > 0) {
    lines.push(`Refundable Deposits      : ${formatPKR(dataset.totals.refundableDeposits)}`);
  }
  lines.push(`GRAND TOTAL EXPENDITURE  : ${formatPKR(dataset.totals.grandTotal)}`);
  lines.push(`Estimated Budget         : ${formatPKR(dataset.totals.estimatedBudget)}`);
  lines.push(
    `${dataset.totals.remainingBudget < 0 ? 'Over Budget              ' : 'Remaining Budget         '}: ${formatPKR(Math.abs(dataset.totals.remainingBudget))}`
  );
  lines.push('');

  if (dataset.isPortfolio && dataset.projectSummaries.length) {
    lines.push(rule('-'));
    lines.push(`PROJECTS PORTFOLIO (${dataset.projectSummaries.length})`);
    lines.push(rule('-'));
    dataset.projectSummaries.forEach((pf, idx) => {
      lines.push(
        `${idx + 1}. ${pf.project.houseNumber} - ${pf.project.name} | Client: ${pf.project.clientName} | Budget: ${formatPKR(pf.estimatedBudget)} | Spend: ${formatPKR(pf.totalExpenditure)} | Remaining: ${formatPKR(pf.remainingBudget)}`
      );
    });
    lines.push('');
  }

  if (dataset.materials.length) {
    lines.push(rule('-'));
    lines.push(`1. MATERIAL PURCHASES (${dataset.materials.length})`);
    lines.push(rule('-'));
    dataset.materials.forEach((m, idx) => {
      lines.push(
        `${idx + 1}. [${formatDate(m.purchaseDate)}]${dataset.isPortfolio ? ` (${projLabel(m.projectId)})` : ''} ${m.name} — ${m.quantity} ${m.unit} @ ${formatPKR(m.unitPrice)} = ${formatPKR(m.totalPrice)} | Supplier: ${m.supplier || '—'} | Status: ${m.paymentStatus} | Receipt: ${dataset.receiptRef(m.attachmentId)}`
      );
    });
    lines.push(`   >> Materials Subtotal: ${formatPKR(dataset.totals.totalMaterials)}`);
    lines.push('');
  }

  if (dataset.workerSummaries.length) {
    lines.push(rule('-'));
    lines.push(`2. LABOUR WORKER SUMMARY (${dataset.workerSummaries.length})`);
    lines.push(rule('-'));
    dataset.workerSummaries.forEach((ws, idx) => {
      lines.push(
        `${idx + 1}. ${ws.worker.name} (${ws.worker.designation}) | Days: ${ws.worker.workingDays || 0} | Total Cost: ${formatPKR(ws.totalLabourCost)} | Paid: ${formatPKR(ws.totalPaid)} | Balance: ${formatPKR(ws.outstandingBalance)}`
      );
    });
    lines.push('');
  }

  if (dataset.payments.length) {
    lines.push(rule('-'));
    lines.push(`3. LABOUR PAYMENTS LOG (${dataset.payments.length})`);
    lines.push(rule('-'));
    dataset.payments.forEach((p, idx) => {
      const w = dataset.workerMap.get(p.workerId);
      lines.push(
        `${idx + 1}. [${formatDate(p.paymentDate)}] ${w ? w.name : '—'} | ${p.paymentType || 'wage'} (${p.paymentMethod || p.method || 'cash'}) — ${formatPKR(p.amount)} | Receipt: ${dataset.receiptRef(p.attachmentId)}${p.description || p.notes ? ` | Note: ${p.description || p.notes}` : ''}`
      );
    });
    lines.push(`   >> Labour Payments Total: ${formatPKR(dataset.totals.totalPaymentsInPeriod)}`);
    lines.push('');
  }

  if (dataset.expenses.length) {
    lines.push(rule('-'));
    lines.push(`4. DAILY SITE EXPENSES (${dataset.expenses.length})`);
    lines.push(rule('-'));
    dataset.expenses.forEach((e, idx) => {
      const cat = t ? t(`exp_${e.category}`) : e.category;
      lines.push(
        `${idx + 1}. [${formatDate(e.date)}] (${cat}) ${e.description} — ${formatPKR(e.amount)} | ${e.paymentMethod || e.method || 'cash'} | Receipt: ${dataset.receiptRef(e.attachmentId)}`
      );
    });
    lines.push(`   >> Daily Expenses Total: ${formatPKR(dataset.totals.totalExpenses)}`);
    lines.push('');
  }

  if ((dataset.fees || []).length) {
    lines.push(rule('-'));
    lines.push(`5. FEES, APPROVALS & DOCUMENTATION EXPENSES (${dataset.fees.length})`);
    lines.push(rule('-'));
    dataset.fees.forEach((f, idx) => {
      const cat = t ? t(`feeCat_${f.category}`) : f.category;
      const auth = f.authority === 'other' && f.customAuthorityName ? f.customAuthorityName : (t ? t(`feeAuth_${f.authority}`) : f.authority);
      lines.push(
        `${idx + 1}. [${formatDate(f.paymentDate)}]${dataset.isPortfolio ? ` (${projLabel(f.projectId)})` : ''} (${cat} · ${auth}) ${f.description} — Total: ${formatPKR(f.amount)} | Paid: ${formatPKR(f.paidAmount)} | Bal: ${formatPKR(f.remainingBalance)} | Challan: ${f.challanNumber || '—'} | Status: ${f.paymentStatus} | Deposit: ${f.depositType || 'non_refundable'} | Docs: ${dataset.feeReceiptRefs(f)}`
      );
    });
    lines.push(`   >> Fees & Documentation Total: ${formatPKR(dataset.totals.totalFees)} (Paid: ${formatPKR(dataset.totals.totalFeesPaid)} | Remaining: ${formatPKR(dataset.totals.totalFeesRemaining)})`);
    lines.push('');
  }

  lines.push(rule('='));
  lines.push('End of Statement — Generated Offline by CONSTRUCT PRO');
  lines.push(rule('='));
  return lines.join('\r\n');
}

export function generateTxtReport(dataset, t, { download = true } = {}) {
  const content = buildTxtReportContent(dataset, t);
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8;' });
  const filename = `${safeFilename(dataset.project.houseNumber)}_${safeFilename(dataset.scope)}_statement_${new Date().toISOString().slice(0, 10)}.txt`;

  if (download) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 300);
  }

  return { blob, filename, content };
}
