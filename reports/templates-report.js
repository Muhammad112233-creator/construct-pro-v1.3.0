/* ==========================================================================
   CONSTRUCT PRO — Blank Printable & Editable Forms (Excel, Word, PDF)
   Strictly contains headings, fields, and blank grids — zero fake data.
   ========================================================================== */

import { todayISO } from '../utils/formatters.js';
import { getBrandLogoDataUrl } from './report-data.js';
import { buildDocxBlob, pXml, tableXml } from './word-report.js';

const NAVY = 'FF172B4D';
const TEAL = 'FF0E7490';
const BORDER = 'FFCBD5E1';

function triggerDownload(blob, filename) {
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

/* ==========================================================================
   1. Blank Excel Templates Workbook (.xlsx)
   ========================================================================== */

export async function generateBlankExcelTemplates({ templateType = 'pack', download = true } = {}) {
  const ExcelJS = window.ExcelJS;
  if (!ExcelJS) throw new Error('ExcelJS offline library is not loaded.');

  const wb = new ExcelJS.Workbook();
  wb.creator = 'CONSTRUCT PRO';
  wb.created = new Date();

  const styleTitle = (ws, title, cols) => {
    ws.mergeCells(1, 1, 1, cols);
    ws.getCell(1, 1).value = `CONSTRUCT PRO — ${title}`;
    ws.getCell(1, 1).font = { bold: true, size: 14, color: { argb: NAVY } };
    ws.getRow(1).height = 26;
    ws.mergeCells(2, 1, 2, cols);
    ws.getCell(2, 1).value = 'Project / House #: ______________________    Client: ______________________    Date: ____________';
    ws.getCell(2, 1).font = { size: 10, color: { argb: 'FF475569' } };
    ws.getRow(2).height = 20;
    ws.addRow([]);
  };

  const addGridSheet = (name, title, headers, widths, blankRows = 20, totalCol = null, formulaFn = null) => {
    const ws = wb.addWorksheet(name);
    ws.columns = widths.map((w) => ({ width: w }));
    styleTitle(ws, title, headers.length);

    const hdrRow = ws.addRow(headers);
    hdrRow.height = 24;
    hdrRow.eachCell((cell) => {
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: NAVY } };
      cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 10 };
      cell.alignment = { vertical: 'middle', horizontal: 'left' };
      cell.border = { top: { style: 'thin' }, bottom: { style: 'thin' }, left: { style: 'thin' }, right: { style: 'thin' } };
    });

    const firstDataRow = hdrRow.number + 1;
    for (let i = 0; i < blankRows; i += 1) {
      const r = ws.addRow(headers.map(() => ''));
      r.height = 22;
      if (formulaFn) {
        formulaFn(r, r.number);
      }
      r.eachCell({ includeEmpty: true }, (cell) => {
        cell.border = {
          top: { style: 'thin', color: { argb: BORDER } },
          bottom: { style: 'thin', color: { argb: BORDER } },
          left: { style: 'thin', color: { argb: BORDER } },
          right: { style: 'thin', color: { argb: BORDER } },
        };
      });
    }

    if (totalCol) {
      const lastDataRow = firstDataRow + blankRows - 1;
      const totRow = ws.addRow(headers.map((_, idx) => (idx === 0 ? 'TOTAL' : '')));
      totRow.height = 24;
      const colLetter = String.fromCharCode(64 + totalCol);
      totRow.getCell(totalCol).value = { formula: `SUM(${colLetter}${firstDataRow}:${colLetter}${lastDataRow})` };
      totRow.getCell(totalCol).numFmt = '"Rs." #,##0.00';
      totRow.eachCell({ includeEmpty: true }, (c) => {
        c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEF3C7' } };
        c.font = { bold: true, size: 11, color: { argb: NAVY } };
        c.border = { top: { style: 'medium', color: { argb: NAVY } }, bottom: { style: 'medium', color: { argb: NAVY } } };
      });
    }
  };

  const want = (k) => templateType === 'pack' || templateType === k;

  if (want('project')) {
    const ws = wb.addWorksheet('Project Info Form');
    ws.columns = [{ width: 32 }, { width: 46 }];
    styleTitle(ws, 'BLANK PROJECT INFORMATION SHEET', 2);
    const hdr = ws.addRow(['Project Field', 'Entry']);
    hdr.eachCell((c) => {
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: TEAL } };
      c.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    });
    const fields = [
      'House / Plot Number',
      'Project Title',
      'Client Full Name',
      'Client Phone / WhatsApp',
      'Site Location / City',
      'Phase / Block / Street',
      'Estimated Budget (PKR)',
      'Start Date',
      'Expected Completion Date',
      'Project Status (Active / Completed)',
      'Scope Description & Notes',
    ];
    fields.forEach((f) => {
      const r = ws.addRow([f, '']);
      r.height = 24;
      r.getCell(1).font = { bold: true, color: { argb: NAVY } };
      r.eachCell({ includeEmpty: true }, (c) => {
        c.border = { top: { style: 'thin', color: { argb: BORDER } }, bottom: { style: 'thin', color: { argb: BORDER } }, left: { style: 'thin', color: { argb: BORDER } }, right: { style: 'thin', color: { argb: BORDER } } };
      });
    });
  }

  if (want('material')) {
    addGridSheet(
      'Material Purchase Form',
      'BLANK MATERIAL PURCHASE REGISTER',
      ['Date', 'Material Name', 'Category', 'Qty', 'Unit', 'Unit Price (PKR)', 'Total Price (PKR)', 'Supplier', 'Paid / Unpaid', 'Receipt Ref'],
      [14, 24, 16, 10, 10, 16, 18, 20, 14, 18],
      20,
      7,
      (row, rNum) => {
        row.getCell(6).numFmt = '"Rs." #,##0.00';
        row.getCell(7).value = { formula: `IF(AND(ISNUMBER(D${rNum}),ISNUMBER(F${rNum})),D${rNum}*F${rNum},0)` };
        row.getCell(7).numFmt = '"Rs." #,##0.00';
      }
    );
  }

  if (want('labour')) {
    addGridSheet(
      'Labour Payment Form',
      'BLANK LABOUR & WAGES PAYMENT SHEET',
      ['Payment Date', 'Worker Name', 'Designation', 'Wage Basis', 'Days / Qty', 'Payment Type', 'Method', 'Amount Paid (PKR)', 'Signature / Notes'],
      [14, 24, 18, 14, 12, 14, 14, 18, 24],
      20,
      8,
      (row) => {
        row.getCell(8).numFmt = '"Rs." #,##0.00';
      }
    );
  }

  if (want('expense')) {
    addGridSheet(
      'Daily Expense Form',
      'BLANK DAILY SITE EXPENSE LOG',
      ['Date', 'Category', 'Description', 'Method', 'Paid By', 'Amount (PKR)', 'Receipt Attached (Y/N)', 'Notes'],
      [14, 18, 32, 14, 18, 18, 20, 24],
      20,
      6,
      (row) => {
        row.getCell(6).numFmt = '"Rs." #,##0.00';
      }
    );
  }

  if (want('fee')) {
    addGridSheet(
      'Fees & Approvals Form',
      'BLANK FEES, APPROVALS & DOCUMENTATION REGISTER',
      ['Payment Date', 'Fee Category', 'Authority / Dept', 'Description / Purpose', 'Challan / Receipt #', 'Amount (PKR)', 'Paid (PKR)', 'Balance (PKR)', 'Deposit Type', 'Status'],
      [14, 22, 18, 28, 18, 16, 16, 16, 16, 14],
      20,
      6,
      (row, rNum) => {
        row.getCell(6).numFmt = '"Rs." #,##0.00';
        row.getCell(7).numFmt = '"Rs." #,##0.00';
        row.getCell(8).value = { formula: `IF(AND(ISNUMBER(F${rNum}),ISNUMBER(G${rNum})),F${rNum}-G${rNum},0)` };
        row.getCell(8).numFmt = '"Rs." #,##0.00';
      }
    );
  }

  if (want('receipt')) {
    addGridSheet(
      'Bill & Receipt Form',
      'BLANK BILL & PAYMENT RECEIPT VOUCHER',
      ['Item #', 'Item / Work Description', 'Qty', 'Unit Price (PKR)', 'Amount (PKR)', 'Remarks'],
      [10, 36, 12, 18, 18, 24],
      12,
      5,
      (row, rNum) => {
        row.getCell(4).numFmt = '"Rs." #,##0.00';
        row.getCell(5).value = { formula: `IF(AND(ISNUMBER(C${rNum}),ISNUMBER(D${rNum})),C${rNum}*D${rNum},0)` };
        row.getCell(5).numFmt = '"Rs." #,##0.00';
      }
    );
  }

  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const filename = `construct-pro-blank-${templateType}-${todayISO()}.xlsx`;
  if (download) triggerDownload(blob, filename);
  return { blob, filename };
}

/* ==========================================================================
   2. Blank Editable Word Forms (.docx)
   ========================================================================== */

export async function generateBlankWordTemplates({ templateType = 'pack', download = true } = {}) {
  const parts = [];
  const want = (k) => templateType === 'pack' || templateType === k;
  const emptyRows = (cols, count = 12) => Array.from({ length: count }, () => Array(cols).fill(''));

  if (want('project')) {
    parts.push(pXml('1. PROJECT INFORMATION FORM (BLANK)', { bold: true, size: 22, color: '172B4D', spaceBefore: 100, spaceAfter: 60, borderBottom: true }));
    parts.push(
      tableXml(
        ['Field Name', 'Project Entry'],
        [
          ['House / Plot Number', ''],
          ['Project Title', ''],
          ['Client Name', ''],
          ['Client Phone / WhatsApp', ''],
          ['Location / Phase / Block', ''],
          ['Estimated Budget (PKR)', ''],
          ['Start Date', ''],
          ['Expected Completion Date', ''],
          ['Notes / Site Instructions', ''],
        ],
        { headerFill: '0E7490' }
      )
    );
  }

  if (want('material')) {
    parts.push(pXml('MATERIAL PURCHASE FORM (BLANK)', { bold: true, size: 22, color: '172B4D', spaceBefore: 100, spaceAfter: 60, borderBottom: true }));
    parts.push(pXml('Project / House #: ______________________    Supplier: ______________________    Date: ____________', { size: 18, color: '475569' }));
    parts.push(tableXml(['Date', 'Material Name', 'Qty & Unit', 'Unit Price', 'Total (PKR)', 'Status / Ref'], emptyRows(6, 14), { headerFill: '172B4D' }));
  }

  if (want('labour')) {
    parts.push(pXml('LABOUR PAYMENT REGISTER (BLANK)', { bold: true, size: 22, color: '172B4D', spaceBefore: 100, spaceAfter: 60, borderBottom: true }));
    parts.push(pXml('Project / House #: ______________________    Period: ______________________    Supervisor: ____________', { size: 18, color: '475569' }));
    parts.push(tableXml(['Date', 'Worker Name', 'Designation', 'Days / Type', 'Amount (PKR)', 'Signature'], emptyRows(6, 14), { headerFill: '0E7490' }));
  }

  if (want('expense')) {
    parts.push(pXml('DAILY SITE EXPENSE FORM (BLANK)', { bold: true, size: 22, color: '172B4D', spaceBefore: 100, spaceAfter: 60, borderBottom: true }));
    parts.push(pXml('Project / House #: ______________________    Date Range: ______________________', { size: 18, color: '475569' }));
    parts.push(tableXml(['Date', 'Category', 'Description', 'Method', 'Amount (PKR)', 'Receipt Ref'], emptyRows(6, 14), { headerFill: '172B4D' }));
  }

  if (want('fee')) {
    parts.push(pXml('FEES, APPROVALS & DOCUMENTATION FORM (BLANK)', { bold: true, size: 22, color: '172B4D', spaceBefore: 100, spaceAfter: 60, borderBottom: true }));
    parts.push(pXml('Project / House #: ______________________    Authority: ______________________', { size: 18, color: '475569' }));
    parts.push(tableXml(['Date', 'Fee Category', 'Authority', 'Purpose / Challan #', 'Amount (PKR)', 'Paid / Bal / Deposit'], emptyRows(6, 14), { headerFill: '0E7490' }));
  }

  if (want('receipt')) {
    parts.push(pXml('BILL & PAYMENT RECEIPT VOUCHER (BLANK)', { bold: true, size: 22, color: '172B4D', spaceBefore: 100, spaceAfter: 60, borderBottom: true }));
    parts.push(pXml('Voucher #: ____________    Project / House #: __________________    Date: ____________', { size: 18, color: '475569' }));
    parts.push(pXml('Paid To / Vendor: ____________________________________    Method: [ ] Cash  [ ] Bank  [ ] Online', { size: 18, color: '475569' }));
    parts.push(tableXml(['Sr.', 'Description of Goods / Work', 'Qty', 'Rate (PKR)', 'Amount (PKR)'], emptyRows(5, 8), { headerFill: '0E7490' }));
    parts.push(pXml('Received By: ________________________        Approved By: ________________________', { size: 18, color: '172B4D', spaceBefore: 140 }));
  }

  const blob = await buildDocxBlob({
    title: 'Blank Printable & Editable Site Forms',
    subtitle: 'CONSTRUCT PRO — Official Blank Templates (No Fabricated Data)',
    bodyParagraphsAndTables: parts,
  });

  const filename = `construct-pro-blank-${templateType}-${todayISO()}.docx`;
  if (download) triggerDownload(blob, filename);
  return { blob, filename };
}

/* ==========================================================================
   3. Blank Printable PDF Forms (.pdf)
   ========================================================================== */

export async function generateBlankPdfTemplates({ templateType = 'pack', download = true } = {}) {
  const jspdfNS = window.jspdf || globalThis.jspdf;
  if (!jspdfNS || !jspdfNS.jsPDF) throw new Error('jsPDF offline library is not loaded.');
  const { jsPDF } = jspdfNS;
  if (typeof jsPDF.API?.autoTable !== 'function' && typeof window.applyPlugin === 'function') {
    window.applyPlugin(jsPDF);
  }
  const runTable = (docInstance, opts) => {
    if (typeof docInstance.autoTable === 'function') docInstance.autoTable(opts);
    else if (typeof window.autoTable === 'function') window.autoTable(docInstance, opts);
    else throw new Error('jsPDF AutoTable plugin is unavailable.');
  };

  const logoDataUrl = await getBrandLogoDataUrl();
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 14;

  const drawHeader = (formTitle) => {
    doc.setFillColor(23, 43, 77);
    doc.rect(0, 0, pageWidth, 26, 'F');
    doc.setFillColor(13, 148, 136);
    doc.rect(0, 26, pageWidth, 1.4, 'F');
    if (logoDataUrl) {
      doc.setFillColor(255, 255, 255);
      doc.roundedRect(margin, 4, 18, 18, 2.5, 2.5, 'F');
      doc.addImage(logoDataUrl, 'PNG', margin + 1.5, 5.5, 15, 15);
    }
    const tx = logoDataUrl ? margin + 22 : margin;
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.text('CONSTRUCT PRO', tx, 11);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.text(formTitle, tx, 18);
    doc.setFontSize(8.5);
    doc.text('Site / House #: __________________   Date: __________', pageWidth - margin, 18, { align: 'right' });
  };

  const forms = templateType === 'pack' ? ['project', 'material', 'labour', 'expense', 'fee', 'receipt'] : [templateType];

  forms.forEach((kind, idx) => {
    if (idx > 0) doc.addPage();

    if (kind === 'project') {
      drawHeader('BLANK PROJECT INFORMATION FORM');
      runTable(doc, {
        theme: 'grid',
        startY: 34,
        headStyles: { fillColor: [23, 43, 77], textColor: 255, fontSize: 9 },
        bodyStyles: { fontSize: 9.5, minCellHeight: 13 },
        margin: { left: margin, right: margin },
        head: [['Project Field', 'Fillable Entry']],
        body: [
          ['House / Plot Number', ''],
          ['Project Title', ''],
          ['Client Name', ''],
          ['Client Contact Number', ''],
          ['Site Location / City', ''],
          ['Phase / Block / Street', ''],
          ['Estimated Budget (PKR)', ''],
          ['Start Date', ''],
          ['Expected Completion Date', ''],
          ['Project Scope & Remarks', ''],
        ],
        columnStyles: { 0: { cellWidth: 62, fontStyle: 'bold' } },
      });
    } else if (kind === 'material') {
      drawHeader('BLANK MATERIAL PURCHASE FORM');
      runTable(doc, {
        theme: 'grid',
        startY: 34,
        headStyles: { fillColor: [23, 43, 77], textColor: 255, fontSize: 8.5 },
        bodyStyles: { minCellHeight: 10 },
        margin: { left: margin, right: margin },
        head: [['Date', 'Material & Category', 'Qty & Unit', 'Unit Price', 'Total (PKR)', 'Supplier / Status']],
        body: Array.from({ length: 18 }, () => ['', '', '', '', '', '']),
        foot: [['', '', '', 'TOTAL', '', '']],
        footStyles: { fillColor: [254, 243, 199], textColor: [23, 43, 77], fontStyle: 'bold' },
      });
    } else if (kind === 'labour') {
      drawHeader('BLANK LABOUR PAYMENT REGISTER');
      runTable(doc, {
        theme: 'grid',
        startY: 34,
        headStyles: { fillColor: [13, 148, 136], textColor: 255, fontSize: 8.5 },
        bodyStyles: { minCellHeight: 10 },
        margin: { left: margin, right: margin },
        head: [['Date', 'Worker Name', 'Designation', 'Days / Type', 'Amount (PKR)', 'Signature']],
        body: Array.from({ length: 18 }, () => ['', '', '', '', '', '']),
        foot: [['', '', '', 'TOTAL', '', '']],
        footStyles: { fillColor: [254, 243, 199], textColor: [23, 43, 77], fontStyle: 'bold' },
      });
    } else if (kind === 'expense') {
      drawHeader('BLANK DAILY EXPENSE LOG');
      runTable(doc, {
        theme: 'grid',
        startY: 34,
        headStyles: { fillColor: [23, 43, 77], textColor: 255, fontSize: 8.5 },
        bodyStyles: { minCellHeight: 10 },
        margin: { left: margin, right: margin },
        head: [['Date', 'Category', 'Description', 'Method', 'Amount (PKR)', 'Receipt Ref']],
        body: Array.from({ length: 18 }, () => ['', '', '', '', '', '']),
        foot: [['', '', '', 'TOTAL', '', '']],
        footStyles: { fillColor: [254, 243, 199], textColor: [23, 43, 77], fontStyle: 'bold' },
      });
    } else if (kind === 'fee') {
      drawHeader('BLANK FEES, APPROVALS & DOCUMENTATION REGISTER');
      runTable(doc, {
        theme: 'grid',
        startY: 34,
        headStyles: { fillColor: [13, 148, 136], textColor: 255, fontSize: 8 },
        bodyStyles: { minCellHeight: 10 },
        margin: { left: margin, right: margin },
        head: [['Date', 'Fee Category', 'Authority', 'Purpose / Challan #', 'Amount (PKR)', 'Paid / Bal / Deposit']],
        body: Array.from({ length: 18 }, () => ['', '', '', '', '', '']),
        foot: [['', '', '', 'TOTAL', '', '']],
        footStyles: { fillColor: [254, 243, 199], textColor: [23, 43, 77], fontStyle: 'bold' },
      });
    } else if (kind === 'receipt') {
      drawHeader('BLANK BILL & PAYMENT RECEIPT VOUCHER');
      doc.setTextColor(23, 43, 77);
      doc.setFontSize(9.5);
      doc.text('Voucher No: ___________________   Paid To: ___________________________', margin, 36);
      doc.text('Payment Method:   [ ] Cash     [ ] Bank Transfer     [ ] JazzCash / EasyPaisa     [ ] Cheque', margin, 44);
      runTable(doc, {
        theme: 'grid',
        startY: 50,
        headStyles: { fillColor: [13, 148, 136], textColor: 255, fontSize: 9 },
        bodyStyles: { minCellHeight: 11 },
        margin: { left: margin, right: margin },
        head: [['Sr #', 'Item / Work Description', 'Qty', 'Unit Price (PKR)', 'Total (PKR)']],
        body: Array.from({ length: 11 }, () => ['', '', '', '', '']),
        foot: [['', '', '', 'GRAND TOTAL', '']],
        footStyles: { fillColor: [254, 243, 199], textColor: [23, 43, 77], fontStyle: 'bold' },
      });
      const sigY = (doc.lastAutoTable?.finalY || 200) + 22;
      doc.setFontSize(9.5);
      doc.text('Received By: _______________________', margin, sigY);
      doc.text('Approved By: _______________________', pageWidth - margin, sigY, { align: 'right' });
    }
  });

  const blob = doc.output('blob');
  const filename = `construct-pro-blank-${templateType}-${todayISO()}.pdf`;
  if (download) triggerDownload(blob, filename);
  return { blob, filename, mimeType: 'application/pdf' };
}
