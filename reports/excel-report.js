/* ==========================================================================
   CONSTRUCT PRO — 6-Worksheet Styled Excel (.xlsx) Generator (Offline ExcelJS)
   ========================================================================== */

import { formatDate, formatDateTime, safeFilename } from '../utils/formatters.js';
import { getBrandLogoDataUrl } from './report-data.js';

const NAVY = 'FF172B4D';
const TEAL = 'FF0E7490';
const SLATE = 'FFF1F5F9';
const BORDER = 'FFCBD5E1';
const ACCENT_BG = 'FFFEF3C7';

function styleHeaderRow(row, bg = NAVY) {
  row.height = 24;
  row.eachCell((cell) => {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } };
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11, name: 'Calibri' };
    cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
    cell.border = {
      top: { style: 'thin', color: { argb: BORDER } },
      bottom: { style: 'thin', color: { argb: BORDER } },
      left: { style: 'thin', color: { argb: BORDER } },
      right: { style: 'thin', color: { argb: BORDER } },
    };
  });
}

function styleDataRow(row, idx) {
  row.height = 20;
  row.eachCell((cell) => {
    if (idx % 2 === 1) {
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: SLATE } };
    }
    cell.font = { size: 10, name: 'Calibri', color: { argb: 'FF1E293B' } };
    cell.alignment = { vertical: 'middle', wrapText: true };
    cell.border = {
      top: { style: 'thin', color: { argb: BORDER } },
      bottom: { style: 'thin', color: { argb: BORDER } },
      left: { style: 'thin', color: { argb: BORDER } },
      right: { style: 'thin', color: { argb: BORDER } },
    };
  });
}

function addTotalRow(sheet, label, colMap, bg = ACCENT_BG) {
  const row = sheet.addRow([]);
  row.height = 24;
  row.getCell(1).value = label;
  Object.entries(colMap).forEach(([colIdx, val]) => {
    const cell = row.getCell(Number(colIdx));
    cell.value = val;
    if (typeof val === 'number' || (val && val.formula)) {
      cell.numFmt = '"Rs." #,##0.00';
      cell.alignment = { horizontal: 'right', vertical: 'middle' };
    }
  });
  row.eachCell({ includeEmpty: true }, (cell) => {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } };
    cell.font = { bold: true, size: 11, name: 'Calibri', color: { argb: 'FF0F172A' } };
    cell.border = {
      top: { style: 'medium', color: { argb: NAVY } },
      bottom: { style: 'medium', color: { argb: NAVY } },
    };
  });
}

export async function generateExcelReport(dataset, t, { download = true } = {}) {
  const ExcelJS = window.ExcelJS;
  if (!ExcelJS) {
    throw new Error('ExcelJS offline vendor library is not loaded.');
  }

  const wb = new ExcelJS.Workbook();
  wb.creator = 'CONSTRUCT PRO';
  wb.created = new Date();
  const logoDataUrl = await getBrandLogoDataUrl();
  const projLabel = (pid) => {
    const p = dataset.projectMap.get(pid);
    return p ? `${p.houseNumber} - ${p.name}` : '—';
  };

  /* ---------------- Sheet 1: Executive Summary ---------------- */
  const sSum = wb.addWorksheet('Summary', { views: [{ showGridLines: true }] });
  sSum.columns = [{ width: 30 }, { width: 42 }, { width: 24 }, { width: 22 }];

  if (logoDataUrl) {
    try {
      const imgId = wb.addImage({ base64: logoDataUrl, extension: 'png' });
      sSum.addImage(imgId, { tl: { col: 0, row: 0 }, ext: { width: 42, height: 42 } });
    } catch {}
  }

  sSum.mergeCells('B1:D1');
  sSum.getCell('B1').value = 'CONSTRUCT PRO — CONSTRUCTION FINANCIAL STATEMENT';
  sSum.getCell('B1').font = { bold: true, size: 15, color: { argb: NAVY }, name: 'Calibri' };
  sSum.mergeCells('B2:D2');
  sSum.getCell('B2').value = `Generated: ${formatDateTime(dataset.generatedAt)} | Scope: ${dataset.scope.toUpperCase()} | Period: ${dataset.periodLabel}`;
  sSum.getCell('B2').font = { size: 10, color: { argb: 'FF475569' } };
  sSum.addRow([]);

  const metaRows = [
    ['Project / House #', `${dataset.project.houseNumber} — ${dataset.project.name}`],
    ['Client Name', dataset.project.clientName],
    ...(dataset.includeClientContact && dataset.project.clientPhone ? [['Client Phone', dataset.project.clientPhone]] : []),
    ['Location / Phase', [dataset.project.phaseBlock, dataset.project.location].filter(Boolean).join(', ') || '—'],
    ['Reporting Period', dataset.periodLabel],
    ['Projects Included', dataset.projects.length],
  ];
  metaRows.forEach(([k, v], idx) => {
    const r = sSum.addRow([k, v]);
    styleDataRow(r, idx);
    r.getCell(1).font = { bold: true, size: 10, color: { argb: NAVY } };
  });

  sSum.addRow([]);
  const sumHdr = sSum.addRow(['Cost Category', 'Records / Notes', 'Amount (PKR)', 'Share']);
  styleHeaderRow(sumHdr, NAVY);

  const matTotalRowIdx = dataset.materials.length + 2;
  const expTotalRowIdx = dataset.expenses.length + 2;
  const payTotalRowIdx = dataset.payments.length + 2;
  const feeTotalRowIdx = (dataset.fees || []).length + 2;

  const rMat = sSum.addRow([
    'Materials & Supplies',
    `${dataset.materials.length} purchase records`,
    dataset.materials.length ? { formula: `Materials!H${matTotalRowIdx}`, result: dataset.totals.totalMaterials } : 0,
    dataset.totals.grandTotal > 0 ? dataset.totals.totalMaterials / dataset.totals.grandTotal : 0,
  ]);
  const rLab = sSum.addRow([
    dataset.period === 'all' && !dataset.isPortfolio ? 'Labour Cost (Accrued Wages & Bonuses)' : 'Labour Payments Disbursed',
    `${dataset.payments.length} payments / ${dataset.workers.length} workers`,
    dataset.period === 'all' ? dataset.totals.totalLabour : (dataset.payments.length ? { formula: `Payments!G${payTotalRowIdx}`, result: dataset.totals.totalLabour } : 0),
    dataset.totals.grandTotal > 0 ? dataset.totals.totalLabour / dataset.totals.grandTotal : 0,
  ]);
  const rExp = sSum.addRow([
    'Daily Site Expenses',
    `${dataset.expenses.length} expense records`,
    dataset.expenses.length ? { formula: `Expenses!F${expTotalRowIdx}`, result: dataset.totals.totalExpenses } : 0,
    dataset.totals.grandTotal > 0 ? dataset.totals.totalExpenses / dataset.totals.grandTotal : 0,
  ]);
  const rFees = sSum.addRow([
    'Fees, Approvals & Documentation',
    `${(dataset.fees || []).length} fee records (Paid: Rs. ${dataset.totals.totalFeesPaid || 0}, Bal: Rs. ${dataset.totals.totalFeesRemaining || 0})`,
    (dataset.fees || []).length ? { formula: `Fees!G${feeTotalRowIdx}`, result: dataset.totals.totalFees || 0 } : 0,
    dataset.totals.grandTotal > 0 ? (dataset.totals.totalFees || 0) / dataset.totals.grandTotal : 0,
  ]);
  [rMat, rLab, rExp, rFees].forEach((r, i) => {
    styleDataRow(r, i);
    r.getCell(3).numFmt = '"Rs." #,##0.00';
    r.getCell(4).numFmt = '0.0%';
  });

  const summaryStart = rMat.number;
  const rGrand = sSum.addRow(['GRAND TOTAL EXPENDITURE', '', { formula: `SUM(C${summaryStart}:C${summaryStart + 3})`, result: dataset.totals.grandTotal }, 1]);
  rGrand.eachCell((c) => {
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: ACCENT_BG } };
    c.font = { bold: true, size: 12, color: { argb: NAVY } };
  });
  rGrand.getCell(3).numFmt = '"Rs." #,##0.00';
  rGrand.getCell(4).numFmt = '0.0%';

  sSum.addRow([]);
  const rEst = sSum.addRow(['Estimated Budget', '', dataset.totals.estimatedBudget, '']);
  const rRem = sSum.addRow(['Remaining Budget', '', { formula: `C${rEst.number}-C${rGrand.number}`, result: dataset.totals.remainingBudget }, '']);
  [rEst, rRem].forEach((r, i) => {
    styleDataRow(r, i);
    r.getCell(1).font = { bold: true, size: 10, color: { argb: NAVY } };
    r.getCell(3).numFmt = '"Rs." #,##0.00';
  });

  /* ---------------- Sheet 2: Projects ---------------- */
  const sProj = wb.addWorksheet('Projects');
  sProj.columns = [
    { width: 16 },
    { width: 28 },
    { width: 22 },
    { width: 18 },
    { width: 26 },
    { width: 14 },
    { width: 14 },
    { width: 18 },
    { width: 18 },
    { width: 18 },
    { width: 20 },
  ];
  const pHdr = sProj.addRow([
    'House / Plot #',
    'Project Name',
    'Client Name',
    'Client Phone',
    'Location',
    'Status',
    'Start Date',
    'Estimated Budget (PKR)',
    'Total Spend (PKR)',
    'Remaining Budget (PKR)',
    'Last Modified',
  ]);
  styleHeaderRow(pHdr, NAVY);
  dataset.projectSummaries.forEach((pf, idx) => {
    const p = pf.project;
    const r = sProj.addRow([
      p.houseNumber,
      p.name,
      p.clientName,
      dataset.includeClientContact ? (p.clientPhone || '—') : 'Hidden',
      [p.phaseBlock, p.location].filter(Boolean).join(', ') || '—',
      p.status,
      p.startDate ? formatDate(p.startDate) : '—',
      Number(pf.estimatedBudget || 0),
      Number(pf.totalExpenditure || 0),
      Number(pf.remainingBudget || 0),
      formatDateTime(p.updatedAt || p.createdAt),
    ]);
    styleDataRow(r, idx);
    [8, 9, 10].forEach((col) => {
      r.getCell(col).numFmt = '"Rs." #,##0.00';
      r.getCell(col).alignment = { horizontal: 'right', vertical: 'middle' };
    });
  });
  if (dataset.projectSummaries.length) {
    const last = dataset.projectSummaries.length + 1;
    addTotalRow(sProj, 'PORTFOLIO TOTAL', {
      8: { formula: `SUM(H2:H${last})`, result: dataset.totals.estimatedBudget },
      9: { formula: `SUM(I2:I${last})`, result: dataset.projectSummaries.reduce((s, p) => s + p.totalExpenditure, 0) },
      10: { formula: `SUM(J2:J${last})`, result: dataset.projectSummaries.reduce((s, p) => s + p.remainingBudget, 0) },
    });
  }

  /* ---------------- Sheet 3: Materials ---------------- */
  const sMat = wb.addWorksheet('Materials');
  sMat.columns = [
    { width: 14 },
    { width: 24 },
    { width: 26 },
    { width: 14 },
    { width: 10 },
    { width: 10 },
    { width: 16 },
    { width: 18 },
    { width: 16 },
    { width: 20 },
    { width: 14 },
    { width: 22 },
  ];
  const mHdr = sMat.addRow([
    'Purchase Date',
    'Project',
    'Material Name',
    'Category',
    'Qty',
    'Unit',
    'Unit Price (PKR)',
    'Total Price (PKR)',
    'Amount Paid (PKR)',
    'Supplier',
    'Status',
    'Receipt Ref',
  ]);
  styleHeaderRow(mHdr, TEAL);
  dataset.materials.forEach((m, idx) => {
    const rowIdx = idx + 2;
    const paid = m.paymentStatus === 'paid' ? Number(m.totalPrice) : m.paymentStatus === 'partial' ? Number(m.paidAmount || 0) : 0;
    const r = sMat.addRow([
      formatDate(m.purchaseDate),
      projLabel(m.projectId),
      m.name,
      t ? t(`cat_${m.category}`) : m.category,
      Number(m.quantity || 0),
      m.unit || '',
      Number(m.unitPrice || 0),
      { formula: `E${rowIdx}*G${rowIdx}`, result: Number(m.totalPrice || 0) },
      paid,
      m.supplier || '—',
      m.paymentStatus || 'unpaid',
      dataset.receiptRef(m.attachmentId),
    ]);
    styleDataRow(r, idx);
    [7, 8, 9].forEach((c) => {
      r.getCell(c).numFmt = '"Rs." #,##0.00';
      r.getCell(c).alignment = { horizontal: 'right', vertical: 'middle' };
    });
  });
  if (dataset.materials.length) {
    const last = dataset.materials.length + 1;
    addTotalRow(sMat, 'TOTAL MATERIALS', {
      8: { formula: `SUM(H2:H${last})`, result: dataset.totals.totalMaterials },
      9: { formula: `SUM(I2:I${last})`, result: dataset.totals.totalMaterialsPaid },
    });
  }

  /* ---------------- Sheet 4: Labour Workers ---------------- */
  const sLab = wb.addWorksheet('Labour');
  sLab.columns = [
    { width: 24 },
    { width: 24 },
    { width: 16 },
    { width: 14 },
    { width: 14 },
    { width: 18 },
    { width: 16 },
    { width: 18 },
    { width: 18 },
    { width: 18 },
  ];
  const lHdr = sLab.addRow([
    'Project',
    'Worker Name',
    'Designation',
    'Wage Basis',
    'Working Days',
    'Earned (PKR)',
    'Bonus / Addl',
    'Total Cost (PKR)',
    'Paid (PKR)',
    'Remaining (PKR)',
  ]);
  styleHeaderRow(lHdr, NAVY);
  dataset.workerSummaries.forEach((ws, idx) => {
    const rowIdx = idx + 2;
    const w = ws.worker;
    const r = sLab.addRow([
      projLabel(w.projectId),
      w.name,
      w.designation,
      w.wageType,
      Number(w.workingDays || 0),
      Number(ws.wageEarned || 0),
      Number(ws.additionalPayments || 0),
      { formula: `F${rowIdx}+G${rowIdx}`, result: Number(ws.totalLabourCost || 0) },
      Number(ws.totalPaid || 0),
      { formula: `H${rowIdx}-I${rowIdx}`, result: Number(ws.outstandingBalance || 0) },
    ]);
    styleDataRow(r, idx);
    [6, 7, 8, 9, 10].forEach((c) => {
      r.getCell(c).numFmt = '"Rs." #,##0.00';
      r.getCell(c).alignment = { horizontal: 'right', vertical: 'middle' };
    });
  });
  if (dataset.workerSummaries.length) {
    const last = dataset.workerSummaries.length + 1;
    addTotalRow(sLab, 'TOTAL LABOUR SUMMARY', {
      8: { formula: `SUM(H2:H${last})`, result: dataset.workerSummaries.reduce((s, w) => s + w.totalLabourCost, 0) },
      9: { formula: `SUM(I2:I${last})`, result: dataset.workerSummaries.reduce((s, w) => s + w.totalPaid, 0) },
      10: { formula: `SUM(J2:J${last})`, result: dataset.workerSummaries.reduce((s, w) => s + w.outstandingBalance, 0) },
    });
  }

  /* ---------------- Sheet 5: Payments ---------------- */
  const sPay = wb.addWorksheet('Payments');
  sPay.columns = [
    { width: 14 },
    { width: 24 },
    { width: 24 },
    { width: 16 },
    { width: 14 },
    { width: 16 },
    { width: 18 },
    { width: 22 },
    { width: 28 },
  ];
  const payHdr = sPay.addRow([
    'Payment Date',
    'Project',
    'Worker',
    'Designation',
    'Payment Type',
    'Method',
    'Amount (PKR)',
    'Receipt Ref',
    'Notes',
  ]);
  styleHeaderRow(payHdr, TEAL);
  dataset.payments.forEach((p, idx) => {
    const w = dataset.workerMap.get(p.workerId);
    const r = sPay.addRow([
      formatDate(p.paymentDate),
      projLabel(p.projectId),
      w ? w.name : '—',
      w ? w.designation : '—',
      p.paymentType || 'wage',
      p.paymentMethod || p.method || 'cash',
      Number(p.amount || 0),
      dataset.receiptRef(p.attachmentId),
      p.description || p.notes || '—',
    ]);
    styleDataRow(r, idx);
    r.getCell(7).numFmt = '"Rs." #,##0.00';
    r.getCell(7).alignment = { horizontal: 'right', vertical: 'middle' };
  });
  if (dataset.payments.length) {
    const last = dataset.payments.length + 1;
    addTotalRow(sPay, 'TOTAL PAYMENTS', {
      7: { formula: `SUM(G2:G${last})`, result: dataset.totals.totalPaymentsInPeriod },
    });
  }

  /* ---------------- Sheet 6: Daily Expenses ---------------- */
  const sExp = wb.addWorksheet('Expenses');
  sExp.columns = [
    { width: 14 },
    { width: 24 },
    { width: 20 },
    { width: 32 },
    { width: 14 },
    { width: 18 },
    { width: 22 },
    { width: 26 },
  ];
  const eHdr = sExp.addRow([
    'Date',
    'Project',
    'Category',
    'Description',
    'Method',
    'Amount (PKR)',
    'Receipt Ref',
    'Notes',
  ]);
  styleHeaderRow(eHdr, NAVY);
  dataset.expenses.forEach((e, idx) => {
    const r = sExp.addRow([
      formatDate(e.date),
      projLabel(e.projectId),
      t ? t(`exp_${e.category}`) : e.category,
      e.description,
      e.paymentMethod || e.method || 'cash',
      Number(e.amount || 0),
      dataset.receiptRef(e.attachmentId),
      e.notes || '—',
    ]);
    styleDataRow(r, idx);
    r.getCell(6).numFmt = '"Rs." #,##0.00';
    r.getCell(6).alignment = { horizontal: 'right', vertical: 'middle' };
  });
  if (dataset.expenses.length) {
    const last = dataset.expenses.length + 1;
    addTotalRow(sExp, 'TOTAL EXPENSES', {
      6: { formula: `SUM(F2:F${last})`, result: dataset.totals.totalExpenses },
    });
  }

  /* ---------------- Sheet 7: Fees & Documentation Expenses ---------------- */
  const sFees = wb.addWorksheet('Fees');
  sFees.columns = [
    { width: 14 },
    { width: 24 },
    { width: 22 },
    { width: 20 },
    { width: 30 },
    { width: 18 },
    { width: 18 },
    { width: 18 },
    { width: 18 },
    { width: 14 },
    { width: 20 },
    { width: 22 },
    { width: 24 },
  ];
  const fHdr = sFees.addRow([
    'Payment Date',
    'Project',
    'Fee Category',
    'Authority / Dept',
    'Description / Purpose',
    'Challan / Receipt #',
    'Total Fee (PKR)',
    'Paid Amount (PKR)',
    'Remaining Balance (PKR)',
    'Status',
    'Deposit Type',
    'Paid To / Department',
    'Supporting Docs',
  ]);
  styleHeaderRow(fHdr, TEAL);
  (dataset.fees || []).forEach((f, idx) => {
    const rowIdx = idx + 2;
    const auth = f.authority === 'other' && f.customAuthorityName ? f.customAuthorityName : (t ? t(`feeAuth_${f.authority}`) : f.authority);
    const cat = t ? t(`feeCat_${f.category}`) : f.category;
    const r = sFees.addRow([
      formatDate(f.paymentDate),
      projLabel(f.projectId),
      cat,
      auth,
      f.description,
      f.challanNumber || '—',
      Number(f.amount || 0),
      Number(f.paidAmount || 0),
      { formula: `G${rowIdx}-H${rowIdx}`, result: Number(f.remainingBalance || 0) },
      f.paymentStatus || 'paid',
      f.depositType || 'non_refundable',
      f.paidTo || '—',
      dataset.feeReceiptRefs ? dataset.feeReceiptRefs(f) : '—',
    ]);
    styleDataRow(r, idx);
    [7, 8, 9].forEach((c) => {
      r.getCell(c).numFmt = '"Rs." #,##0.00';
      r.getCell(c).alignment = { horizontal: 'right', vertical: 'middle' };
    });
  });
  if ((dataset.fees || []).length) {
    const last = dataset.fees.length + 1;
    addTotalRow(sFees, 'TOTAL FEES & DOCS', {
      7: { formula: `SUM(G2:G${last})`, result: dataset.totals.totalFees || 0 },
      8: { formula: `SUM(H2:H${last})`, result: dataset.totals.totalFeesPaid || 0 },
      9: { formula: `SUM(I2:I${last})`, result: dataset.totals.totalFeesRemaining || 0 },
    });
  }

  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const filename = `${safeFilename(dataset.project.houseNumber)}_${safeFilename(dataset.scope)}_report_${new Date().toISOString().slice(0, 10)}.xlsx`;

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

  return { blob, filename };
}
