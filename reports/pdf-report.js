/* ==========================================================================
   CONSTRUCT PRO — Stage 11: Client-Facing Print-Ready PDF Generator
   Uses local jsPDF + autoTable, plus RTL Urdu canvas pagination when lang='ur'.
   ========================================================================== */

import { formatDate, formatNumber, formatPKR, todayISO } from '../utils/formatters.js';
import { getBrandLogoDataUrl } from './report-data.js';

export async function generatePdfReport(report, { t, lang = 'en' }) {
  const jspdfNS = window.jspdf || globalThis.jspdf;
  if (!jspdfNS || !jspdfNS.jsPDF) {
    throw new Error('PDF library (jsPDF) is not loaded yet.');
  }
  const { jsPDF } = jspdfNS;
  if (typeof jsPDF.API?.autoTable !== 'function' && typeof window.applyPlugin === 'function') {
    window.applyPlugin(jsPDF);
  }
  const runTable = (docInstance, opts) => {
    if (typeof docInstance.autoTable === 'function') {
      docInstance.autoTable(opts);
    } else if (typeof window.autoTable === 'function') {
      window.autoTable(docInstance, opts);
    } else {
      throw new Error('jsPDF AutoTable plugin is unavailable.');
    }
  };
  const logoDataUrl = await getBrandLogoDataUrl();
  const p = report.project;

  // Urdu RTL mode uses browser native Urdu font engine on high-DPI A4 Canvas pages embedded into jsPDF
  if (lang === 'ur') {
    return generateUrduCanvasPdf(report, { jsPDF, logoDataUrl, t });
  }

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 14;

  // Branded Navy Header Banner
  doc.setFillColor(23, 43, 77); // #172B4D
  doc.rect(0, 0, pageWidth, 32, 'F');
  doc.setFillColor(13, 148, 136); // Accent Teal stripe
  doc.rect(0, 32, pageWidth, 1.5, 'F');

  if (logoDataUrl) {
    doc.setFillColor(255, 255, 255);
    doc.roundedRect(margin, 5.5, 21, 21, 3, 3, 'F');
    doc.addImage(logoDataUrl, 'PNG', margin + 1.5, 7, 18, 18);
  }

  const textX = logoDataUrl ? margin + 25 : margin;
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text('CONSTRUCT PRO', textX, 14.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(203, 213, 225);
  doc.text('Manage Your Builds Easily · Client Construction Financial Report', textX, 21);

  doc.setFontSize(8.5);
  doc.text(`Generated: ${formatDate(todayISO())}`, pageWidth - margin, 14.5, { align: 'right' });
  doc.text(`Period: ${report.periodLabel}`, pageWidth - margin, 21, { align: 'right' });

  // Project Details Card
  let y = 41;
  doc.setFillColor(245, 247, 251);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(margin, y, pageWidth - margin * 2, 26, 2.5, 2.5, 'FD');

  doc.setTextColor(23, 32, 51);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text(`${p.houseNumber} — ${p.name}`, margin + 4, y + 7.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  const clientPhoneTxt = report.includeClientContact && p.clientPhone ? ` (${p.clientPhone})` : '';
  doc.text(`Client: ${p.clientName}${clientPhoneTxt}`, margin + 4, y + 14.5);
  doc.text(`Location: ${[p.phaseBlock, p.location].filter(Boolean).join(', ') || '—'}`, margin + 4, y + 20.5);
  doc.text(`Scope: ${String(report.scope || 'complete').toUpperCase()} · ${String(p.status || 'active').toUpperCase()}`, pageWidth - margin - 4, y + 14.5, { align: 'right' });

  y += 32;

  // Executive Financial Summary Grid (Materials, Labour, Expenses, Fees & Docs, Grand Total)
  const boxW = (pageWidth - margin * 2 - 12) / 5;
  const kpis = [
    { label: 'Material Cost', val: formatPKR(report.totals.totalMaterials, { compact: true }), color: [37, 99, 235] },
    { label: 'Labour Cost', val: formatPKR(report.totals.totalLabour, { compact: true }), color: [13, 148, 136] },
    { label: 'Daily Expenses', val: formatPKR(report.totals.totalExpenses, { compact: true }), color: [217, 119, 6] },
    { label: 'Fees & Docs', val: formatPKR(report.totals.totalFees || 0, { compact: true }), color: [124, 58, 237] },
    { label: 'Grand Total', val: formatPKR(report.totals.grandTotal, { compact: true }), color: [23, 43, 77] },
  ];

  kpis.forEach((k, idx) => {
    const bx = margin + idx * (boxW + 3);
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(bx, y, boxW, 18, 2, 2, 'FD');
    doc.setFillColor(...k.color);
    doc.rect(bx, y, boxW, 1.5, 'F');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(k.label, bx + 2.5, y + 6.5);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(23, 32, 51);
    doc.text(k.val, bx + 2.5, y + 13.5);
  });

  y += 23;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `Estimated Budget: ${formatPKR(report.totals.estimatedBudget)}   |   Remaining Budget: ${formatPKR(report.totals.remainingBudget)}`,
    margin,
    y
  );
  y += 6;

  const tableStyles = {
    theme: 'grid',
    headStyles: { fillColor: [23, 43, 77], textColor: 255, fontSize: 8.5, fontStyle: 'bold' },
    bodyStyles: { fontSize: 7.8, textColor: [23, 32, 51] },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    margin: { left: margin, right: margin },
  };

  if (report.isPortfolio && report.projectSummaries?.length) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(23, 43, 77);
    doc.text(`Portfolio Projects (${report.projectSummaries.length})`, margin, y + 4);
    runTable(doc, {
      ...tableStyles,
      startY: y + 6.5,
      head: [['Project', 'Client', 'Budget', 'Total Spend', 'Remaining']],
      body: report.projectSummaries.map((pf) => [
        `${pf.project.houseNumber} - ${pf.project.name}`,
        pf.project.clientName,
        formatPKR(pf.estimatedBudget),
        formatPKR(pf.totalExpenditure),
        formatPKR(pf.remainingBudget),
      ]),
      columnStyles: { 2: { halign: 'right' }, 3: { halign: 'right', fontStyle: 'bold' }, 4: { halign: 'right' } },
    });
    y = (doc.lastAutoTable?.finalY || y + 30) + 8;
  }

  // Section 1: Materials
  if (report.materials.length) {
    if (y > pageHeight - 40) { doc.addPage(); y = 16; }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(23, 43, 77);
    doc.text(`Material Purchases (${report.materials.length})`, margin, y + 4);

    runTable(doc, {
      ...tableStyles,
      startY: y + 6.5,
      head: [['Date', 'Material', 'Qty & Unit', 'Unit Price', 'Supplier & Receipt', 'Total (PKR)']],
      body: report.materials.map((m) => [
        formatDate(m.purchaseDate),
        `${m.name} (${t(`cat_${m.category}`)})`,
        `${formatNumber(m.quantity)} ${m.unit}`,
        formatPKR(m.unitPrice),
        `${m.supplier || '—'} · ${report.receiptRef(m.attachmentId)}`,
        formatPKR(m.totalPrice),
      ]),
      foot: [['', '', '', '', 'Total Materials', formatPKR(report.totals.totalMaterials)]],
      footStyles: { fillColor: [239, 246, 255], textColor: [23, 43, 77], fontStyle: 'bold', fontSize: 8.5 },
      columnStyles: { 3: { halign: 'right' }, 5: { halign: 'right', fontStyle: 'bold' } },
    });
    y = (doc.lastAutoTable?.finalY || y + 30) + 8;
  }

  // Section 2: Labour Payments & Worker Balances
  if (report.payments.length) {
    if (y > pageHeight - 40) { doc.addPage(); y = 16; }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(23, 43, 77);
    doc.text(`Labour Payments (${report.payments.length})`, margin, y + 4);

    runTable(doc, {
      ...tableStyles,
      startY: y + 6.5,
      head: [['Date', 'Worker & Designation', 'Type', 'Method', 'Receipt Ref', 'Amount (PKR)']],
      body: report.payments.map((pay) => {
        const w = report.workerMap.get(pay.workerId);
        return [
          formatDate(pay.paymentDate),
          w ? `${w.name} (${w.designation})` : 'Worker',
          pay.paymentType,
          pay.method || pay.paymentMethod || 'cash',
          report.receiptRef(pay.attachmentId),
          formatPKR(pay.amount),
        ];
      }),
      foot: [['', '', '', '', 'Total Labour Payments (Period)', formatPKR(report.totals.totalPaymentsInPeriod)]],
      footStyles: { fillColor: [240, 253, 250], textColor: [13, 148, 136], fontStyle: 'bold', fontSize: 8.5 },
      columnStyles: { 5: { halign: 'right', fontStyle: 'bold' } },
    });
    y = (doc.lastAutoTable?.finalY || y + 30) + 8;
  }

  if (report.workerSummaries.length) {
    if (y > pageHeight - 40) { doc.addPage(); y = 16; }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(23, 43, 77);
    doc.text(`Worker Cost & Balance Summary (${report.workerSummaries.length})`, margin, y + 4);

    runTable(doc, {
      ...tableStyles,
      startY: y + 6.5,
      head: [['Worker', 'Designation', 'Days', 'Total Cost', 'Amount Paid', 'Balance']],
      body: report.workerSummaries.map((ws) => [
        ws.worker.name,
        ws.worker.designation,
        String(ws.worker.workingDays || 0),
        formatPKR(ws.totalLabourCost),
        formatPKR(ws.totalPaid),
        formatPKR(ws.outstandingBalance),
      ]),
      columnStyles: { 2: { halign: 'right' }, 3: { halign: 'right' }, 4: { halign: 'right' }, 5: { halign: 'right', fontStyle: 'bold' } },
    });
    y = (doc.lastAutoTable?.finalY || y + 30) + 8;
  }

  // Section 3: Daily Expenses
  if (report.expenses.length) {
    if (y > pageHeight - 40) { doc.addPage(); y = 16; }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(23, 43, 77);
    doc.text(`Daily / Other Expenses (${report.expenses.length})`, margin, y + 4);

    runTable(doc, {
      ...tableStyles,
      startY: y + 6.5,
      head: [['Date', 'Category', 'Description', 'Method & Receipt', 'Amount (PKR)']],
      body: report.expenses.map((e) => [
        formatDate(e.date),
        t(`exp_${e.category}`),
        e.description,
        `${e.method || e.paymentMethod || 'cash'} · ${report.receiptRef(e.attachmentId)}`,
        formatPKR(e.amount),
      ]),
      foot: [['', '', '', 'Total Daily Expenses', formatPKR(report.totals.totalExpenses)]],
      footStyles: { fillColor: [255, 251, 235], textColor: [180, 83, 9], fontStyle: 'bold', fontSize: 8.5 },
      columnStyles: { 4: { halign: 'right', fontStyle: 'bold' } },
    });
    y = (doc.lastAutoTable?.finalY || y + 30) + 8;
  }

  // Section 4: Fees, Approvals & Documentation Expenses
  if ((report.fees || []).length) {
    if (y > pageHeight - 40) { doc.addPage(); y = 16; }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(23, 43, 77);
    doc.text(`Fees, Approvals & Documentation (${report.fees.length})`, margin, y + 4);

    runTable(doc, {
      ...tableStyles,
      startY: y + 6.5,
      head: [['Date', 'Category & Authority', 'Purpose & Challan #', 'Deposit / Status', 'Paid / Bal', 'Amount (PKR)']],
      body: report.fees.map((f) => {
        const auth = f.authority === 'other' && f.customAuthorityName ? f.customAuthorityName : (t ? t(`feeAuth_${f.authority}`) : f.authority);
        const cat = t ? t(`feeCat_${f.category}`) : f.category;
        const depTxt = f.depositType === 'refundable' ? 'Refundable' : f.depositType === 'refunded' ? 'Refunded' : 'Standard';
        return [
          formatDate(f.paymentDate),
          `${cat}\n${auth}`,
          `${f.description}${f.challanNumber ? `\nChallan: ${f.challanNumber}` : ''}`,
          `${depTxt} · ${String(f.paymentStatus || 'paid').toUpperCase()}`,
          `${formatPKR(f.paidAmount, { compact: true })} / ${formatPKR(f.remainingBalance, { compact: true })}`,
          formatPKR(f.amount),
        ];
      }),
      foot: [['', '', '', `Paid: ${formatPKR(report.totals.totalFeesPaid)}`, `Bal: ${formatPKR(report.totals.totalFeesRemaining)}`, formatPKR(report.totals.totalFees)]],
      footStyles: { fillColor: [243, 232, 255], textColor: [91, 33, 182], fontStyle: 'bold', fontSize: 8.2 },
      columnStyles: { 4: { halign: 'right' }, 5: { halign: 'right', fontStyle: 'bold' } },
    });
    y = (doc.lastAutoTable?.finalY || y + 30) + 10;
  }

  // Grand Summary Box
  if (y > pageHeight - 36) { doc.addPage(); y = 16; }
  doc.setFillColor(23, 43, 77);
  doc.roundedRect(margin, y, pageWidth - margin * 2, 16, 2.5, 2.5, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('GRAND TOTAL EXPENDITURE', margin + 5, y + 10);
  doc.text(formatPKR(report.totals.grandTotal), pageWidth - margin - 5, y + 10, { align: 'right' });

  // Page numbers
  const totalPages = doc.internal.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(148, 163, 184);
    doc.text(`CONSTRUCT PRO — Local Construction Management Software`, margin, pageHeight - 7);
    doc.text(`Page ${i} of ${totalPages}`, pageWidth - margin, pageHeight - 7, { align: 'right' });
  }

  const blob = doc.output('blob');
  const slug = p.houseNumber.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  return { blob, filename: `construct-pro-report-${slug}-${todayISO()}.pdf`, mimeType: 'application/pdf' };
}

async function generateUrduCanvasPdf(report, { jsPDF, logoDataUrl, t }) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const p = report.project;

  const pageW = 1240;
  const pageH = 1754; // A4 aspect ratio
  const margin = 64;

  const pages = [];
  let canvas = document.createElement('canvas');
  canvas.width = pageW;
  canvas.height = pageH;
  let ctx = canvas.getContext('2d');
  let y = 0;

  const startNewPage = () => {
    canvas = document.createElement('canvas');
    canvas.width = pageW;
    canvas.height = pageH;
    ctx = canvas.getContext('2d');
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, pageW, pageH);
    pages.push(canvas);
    y = margin;
  };

  startNewPage();

  // Header Banner
  ctx.fillStyle = '#172B4D';
  ctx.fillRect(0, 0, pageW, 170);
  ctx.fillStyle = '#0D9488';
  ctx.fillRect(0, 170, pageW, 8);

  if (logoDataUrl) {
    const img = await new Promise((res) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = () => res(null);
      i.src = logoDataUrl;
    });
    if (img) {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(margin, 32, 106, 106);
      ctx.drawImage(img, margin + 10, 42, 86, 86);
    }
  }

  ctx.direction = 'rtl';
  ctx.textAlign = 'right';
  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 40px "Segoe UI", Tahoma, Arial, sans-serif';
  ctx.fillText('CONSTRUCT PRO — کلائنٹ رپورٹ', pageW - margin, 74);

  ctx.fillStyle = '#CBD5E1';
  ctx.font = '24px "Segoe UI", Tahoma, Arial, sans-serif';
  ctx.fillText(`${t('tagline')} · ${report.periodLabel}`, pageW - margin, 124);

  y = 220;

  // Project box
  ctx.fillStyle = '#F5F7FB';
  ctx.fillRect(margin, y, pageW - margin * 2, 150);
  ctx.fillStyle = '#172033';
  ctx.font = 'bold 30px "Segoe UI", Tahoma, Arial, sans-serif';
  ctx.fillText(`${p.houseNumber} — ${p.name}`, pageW - margin - 24, y + 52);
  ctx.font = '24px "Segoe UI", Tahoma, Arial, sans-serif';
  ctx.fillStyle = '#475569';
  ctx.fillText(`${t('clientName')}: ${p.clientName}   |   ${t('location')}: ${[p.phaseBlock, p.location].filter(Boolean).join(', ')}`, pageW - margin - 24, y + 104);
  y += 186;

  // Financial Summary Lines
  const summaryRows = [
    [t('estimatedBudget'), formatPKR(report.totals.estimatedBudget)],
    [t('materialExpenses'), formatPKR(report.totals.totalMaterials)],
    [t('labourPayments'), formatPKR(report.totals.totalLabour)],
    [t('otherExpenses'), formatPKR(report.totals.totalExpenses)],
    [t('feesExpenses'), formatPKR(report.totals.totalFees || 0)],
    [t('grandTotal'), formatPKR(report.totals.grandTotal)],
    [t('remainingBudget'), formatPKR(report.totals.remainingBudget)],
  ];

  for (const [idx, [label, val]] of summaryRows.entries()) {
    const isGrand = idx === 5;
    ctx.fillStyle = isGrand ? '#172B4D' : idx % 2 === 0 ? '#F8FAFC' : '#FFFFFF';
    ctx.fillRect(margin, y, pageW - margin * 2, 54);
    ctx.fillStyle = isGrand ? '#FFFFFF' : '#172033';
    ctx.font = isGrand ? 'bold 26px "Segoe UI", Tahoma, Arial, sans-serif' : '24px "Segoe UI", Tahoma, Arial, sans-serif';
    ctx.textAlign = 'right';
    ctx.direction = 'rtl';
    ctx.fillText(label, pageW - margin - 20, y + 36);
    ctx.textAlign = 'left';
    ctx.direction = 'ltr';
    ctx.fillText(val, margin + 20, y + 36);
    y += 56;
  }

  y += 28;

  const drawRowList = (heading, rows) => {
    if (!rows.length) return;
    if (y > pageH - 180) startNewPage();
    ctx.direction = 'rtl';
    ctx.textAlign = 'right';
    ctx.fillStyle = '#172B4D';
    ctx.font = 'bold 28px "Segoe UI", Tahoma, Arial, sans-serif';
    ctx.fillText(heading, pageW - margin, y + 32);
    y += 50;

    for (const [idx, item] of rows.entries()) {
      if (y > pageH - 110) startNewPage();
      ctx.fillStyle = idx % 2 === 0 ? '#F8FAFC' : '#FFFFFF';
      ctx.fillRect(margin, y, pageW - margin * 2, 48);
      ctx.fillStyle = '#172033';
      ctx.font = '21px "Segoe UI", Tahoma, Arial, sans-serif';
      ctx.direction = 'rtl';
      ctx.textAlign = 'right';
      ctx.fillText(item.left, pageW - margin - 16, y + 32);
      ctx.direction = 'ltr';
      ctx.textAlign = 'left';
      ctx.fillText(item.right, margin + 16, y + 32);
      y += 50;
    }
    y += 24;
  };

  drawRowList(
    `${t('materialManagement')} (${report.materials.length})`,
    report.materials.map((m) => ({
      left: `${formatDate(m.purchaseDate)} · ${m.name} (${m.quantity} ${m.unit})`,
      right: formatPKR(m.totalPrice),
    }))
  );

  drawRowList(
    `${t('paymentHistory')} (${report.payments.length})`,
    report.payments.map((pay) => {
      const w = report.workerMap.get(pay.workerId);
      return {
        left: `${formatDate(pay.paymentDate)} · ${w?.name || ''} — ${pay.description || pay.paymentType}`,
        right: formatPKR(pay.amount),
      };
    })
  );

  drawRowList(
    `${t('dailyExpenses')} (${report.expenses.length})`,
    report.expenses.map((e) => ({
      left: `${formatDate(e.date)} · ${t(`exp_${e.category}`)} — ${e.description}`,
      right: formatPKR(e.amount),
    }))
  );

  drawRowList(
    `${t('fees')} (${(report.fees || []).length})`,
    (report.fees || []).map((f) => {
      const auth = f.authority === 'other' && f.customAuthorityName ? f.customAuthorityName : t(`feeAuth_${f.authority}`);
      return {
        left: `${formatDate(f.paymentDate)} · ${t(`feeCat_${f.category}`)} (${auth}) — ${f.description}`,
        right: formatPKR(f.amount),
      };
    })
  );

  pages.forEach((pgCanvas, i) => {
    if (i > 0) doc.addPage();
    const imgData = pgCanvas.toDataURL('image/png');
    doc.addImage(imgData, 'PNG', 0, 0, 210, 297);
  });

  const blob = doc.output('blob');
  const slug = p.houseNumber.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  return { blob, filename: `construct-pro-urdu-report-${slug}-${todayISO()}.pdf`, mimeType: 'application/pdf' };
}
