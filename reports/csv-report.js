/* ==========================================================================
   CONSTRUCT PRO — CSV Report Generator (Excel UTF-8 BOM safe)
   ========================================================================== */

import { escapeCsvCell, roundMoney, todayISO } from '../utils/formatters.js';

export function generateCsvReport(report, { t }) {
  const lines = [];
  const p = report.project;
  const projLabel = (pid) => {
    const pr = report.projectMap?.get(pid);
    return pr ? `${pr.houseNumber} - ${pr.name}` : p.houseNumber;
  };

  lines.push(['CONSTRUCT PRO — Manage Your Builds Easily'].map(escapeCsvCell).join(','));
  lines.push([
    'Project',
    `${p.houseNumber} - ${p.name}`,
    'Client',
    p.clientName,
    ...(report.includeClientContact && p.clientPhone ? ['Phone', p.clientPhone] : []),
  ].map(escapeCsvCell).join(','));
  lines.push(['Location', [p.phaseBlock, p.location].filter(Boolean).join(', '), 'Reporting Period', report.periodLabel, 'Scope', report.scope].map(escapeCsvCell).join(','));
  lines.push('');
  lines.push(['FINANCIAL SUMMARY (PKR)'].map(escapeCsvCell).join(','));
  lines.push(['Estimated Budget', report.totals.estimatedBudget].map(escapeCsvCell).join(','));
  lines.push(['Total Material Cost', report.totals.totalMaterials].map(escapeCsvCell).join(','));
  lines.push(['Total Labour Cost', report.totals.totalLabour].map(escapeCsvCell).join(','));
  lines.push(['Other Daily Expenses', report.totals.totalExpenses].map(escapeCsvCell).join(','));
  lines.push(['Fees, Approvals & Documentation', report.totals.totalFees || 0].map(escapeCsvCell).join(','));
  lines.push(['Fees Paid', report.totals.totalFeesPaid || 0].map(escapeCsvCell).join(','));
  lines.push(['Fees Remaining Balance', report.totals.totalFeesRemaining || 0].map(escapeCsvCell).join(','));
  lines.push(['Refundable Security Deposits', report.totals.refundableDeposits || 0].map(escapeCsvCell).join(','));
  lines.push(['Grand Total Expenditure', report.totals.grandTotal].map(escapeCsvCell).join(','));
  lines.push(['Remaining Budget', report.totals.remainingBudget].map(escapeCsvCell).join(','));
  lines.push('');

  lines.push([
    'Date',
    'Project',
    'Section',
    'Title / Material / Worker',
    'Category / Type',
    'Quantity & Unit',
    'Unit Price (PKR)',
    'Supplier / Method / Status',
    'Amount (PKR)',
    'Receipt Ref',
    'Notes',
  ].map(escapeCsvCell).join(','));

  for (const m of report.materials) {
    lines.push([
      m.purchaseDate,
      projLabel(m.projectId),
      'Material',
      m.name,
      t(`cat_${m.category}`),
      `${m.quantity} ${m.unit}`,
      roundMoney(m.unitPrice),
      `${m.supplier || '-'} (${m.paymentStatus})`,
      roundMoney(m.totalPrice),
      report.receiptRef ? report.receiptRef(m.attachmentId) : '—',
      m.notes || m.description || '',
    ].map(escapeCsvCell).join(','));
  }

  for (const pay of report.payments) {
    const wrk = report.workerMap.get(pay.workerId);
    lines.push([
      pay.paymentDate,
      projLabel(pay.projectId),
      'Labour Payment',
      wrk ? `${wrk.name} (${wrk.designation})` : 'Worker',
      pay.paymentType,
      '—',
      '—',
      pay.method || pay.paymentMethod || 'cash',
      roundMoney(pay.amount),
      report.receiptRef ? report.receiptRef(pay.attachmentId) : '—',
      pay.notes || pay.description || '',
    ].map(escapeCsvCell).join(','));
  }

  for (const exp of report.expenses) {
    lines.push([
      exp.date,
      projLabel(exp.projectId),
      'Daily Expense',
      exp.description,
      t(`exp_${exp.category}`),
      '—',
      '—',
      exp.method || exp.paymentMethod || 'cash',
      roundMoney(exp.amount),
      report.receiptRef ? report.receiptRef(exp.attachmentId) : '—',
      exp.notes || '',
    ].map(escapeCsvCell).join(','));
  }

  for (const fee of report.fees || []) {
    const authDisp = fee.authority === 'other' && fee.customAuthorityName ? fee.customAuthorityName : (t ? t(`feeAuth_${fee.authority}`) : fee.authority);
    const catDisp = t ? t(`feeCat_${fee.category}`) : fee.category;
    lines.push([
      fee.paymentDate,
      projLabel(fee.projectId),
      'Fees & Documentation',
      fee.description,
      `${catDisp} · ${authDisp}`,
      fee.depositType || 'non_refundable',
      fee.challanNumber || '—',
      `${fee.paidTo || authDisp} (${fee.paymentStatus} · Paid: ${roundMoney(fee.paidAmount)} · Bal: ${roundMoney(fee.remainingBalance)})`,
      roundMoney(fee.amount),
      report.feeReceiptRefs ? report.feeReceiptRefs(fee) : '—',
      fee.notes || '',
    ].map(escapeCsvCell).join(','));
  }

  const csvContent = '\uFEFF' + lines.join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const slug = p.houseNumber.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  const filename = `construct-pro-report-${slug}-${todayISO()}.csv`;

  return { blob, filename, mimeType: 'text/csv' };
}
