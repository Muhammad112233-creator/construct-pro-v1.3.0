/* ==========================================================================
   CONSTRUCT PRO — Editable Word (.docx) OOXML Generator (Offline JSZip)
   ========================================================================== */

import { formatDate, formatDateTime, formatPKR, safeFilename } from '../utils/formatters.js';
import { getBrandLogoDataUrl } from './report-data.js';

function escXml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function dataUrlToBytes(dataUrl) {
  const base64 = String(dataUrl).split(',')[1] || '';
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

function pXml(text, { bold = false, size = 20, color = '1E293B', spaceBefore = 40, spaceAfter = 80, align = 'left', borderBottom = false } = {}) {
  const bdr = borderBottom
    ? `<w:pBdr><w:bottom w:val="single" w:sz="8" w:space="4" w:color="0E7490"/></w:pBdr>`
    : '';
  return `<w:p>
    <w:pPr><w:spacing w:before="${spaceBefore}" w:after="${spaceAfter}"/><w:jc w:val="${align}"/>${bdr}</w:pPr>
    <w:r>
      <w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/>${bold ? '<w:b/>' : ''}<w:color w:val="${color}"/><w:sz w:val="${size}"/><w:szCs w:val="${size}"/></w:rPr>
      <w:t xml:space="preserve">${escXml(text)}</w:t>
    </w:r>
  </w:p>`;
}

function tableXml(headers, rows, { headerFill = '172B4D', rightCols = [], zebra = true } = {}) {
  const colCount = headers.length || 1;
  const colW = Math.floor(9360 / colCount);
  const rightSet = new Set(rightCols);

  const cellXml = (text, { fill = null, bold = false, color = '1E293B', align = 'left', width = colW } = {}) => {
    const shd = fill ? `<w:shd w:val="clear" w:color="auto" w:fill="${fill}"/>` : '';
    return `<w:tc>
      <w:tcPr><w:tcW w:w="${width}" w:type="dxa"/>${shd}<w:tcMar><w:top w:w="90" w:type="dxa"/><w:bottom w:w="90" w:type="dxa"/><w:left w:w="110" w:type="dxa"/><w:right w:w="110" w:type="dxa"/></w:tcMar></w:tcPr>
      <w:p><w:pPr><w:spacing w:before="20" w:after="20"/><w:jc w:val="${align}"/></w:pPr>
        <w:r><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/>${bold ? '<w:b/>' : ''}<w:color w:val="${color}"/><w:sz w:val="18"/><w:szCs w:val="18"/></w:rPr><w:t xml:space="preserve">${escXml(text)}</w:t></w:r>
      </w:p>
    </w:tc>`;
  };

  const hdrRow = `<w:tr><w:trPr><w:tblHeader/></w:trPr>${headers
    .map((h, i) => cellXml(h, { fill: headerFill, bold: true, color: 'FFFFFF', align: rightSet.has(i) ? 'right' : 'left' }))
    .join('')}</w:tr>`;

  const bodyRows = rows
    .map((r, idx) => {
      const isTotal = r && r.__total;
      const cells = isTotal ? r.cells : r;
      const fill = isTotal ? 'FEF3C7' : zebra && idx % 2 === 1 ? 'F8FAFC' : null;
      return `<w:tr>${cells
        .map((c, i) =>
          cellXml(c, {
            fill,
            bold: isTotal,
            color: isTotal ? '172B4D' : '1E293B',
            align: rightSet.has(i) ? 'right' : 'left',
          })
        )
        .join('')}</w:tr>`;
    })
    .join('');

  return `<w:tbl>
    <w:tblPr>
      <w:tblW w:w="9360" w:type="dxa"/>
      <w:tblBorders>
        <w:top w:val="single" w:sz="6" w:space="0" w:color="CBD5E1"/>
        <w:left w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>
        <w:bottom w:val="single" w:sz="8" w:space="0" w:color="172B4D"/>
        <w:right w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>
        <w:insideH w:val="single" w:sz="4" w:space="0" w:color="E2E8F0"/>
        <w:insideV w:val="single" w:sz="4" w:space="0" w:color="E2E8F0"/>
      </w:tblBorders>
    </w:tblPr>
    ${hdrRow}
    ${bodyRows}
  </w:tbl><w:p><w:pPr><w:spacing w:before="40" w:after="80"/></w:pPr></w:p>`;
}

function logoDrawingXml(rId = 'rIdLogo') {
  return `<w:p><w:pPr><w:spacing w:before="0" w:after="60"/></w:pPr><w:r><w:drawing>
    <wp:inline distT="0" distB="0" distL="0" distR="0" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing">
      <wp:extent cx="342900" cy="342900"/>
      <wp:docPr id="1" name="CONSTRUCT PRO Logo"/>
      <a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
        <a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">
          <pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">
            <pic:nvPicPr><pic:cNvPr id="0" name="logo.png"/><pic:cNvPicPr/></pic:nvPicPr>
            <pic:blipFill><a:blip r:embed="${rId}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>
            <pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="342900" cy="342900"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>
          </pic:pic>
        </a:graphicData>
      </a:graphic>
    </wp:inline>
  </w:drawing></w:r></w:p>`;
}

export async function buildDocxBlob({ title, subtitle = '', bodyParagraphsAndTables = [] }) {
  const JSZip = window.JSZip;
  if (!JSZip) {
    throw new Error('JSZip offline vendor library is not loaded.');
  }

  const zip = new JSZip();
  const logoDataUrl = await getBrandLogoDataUrl();
  const hasLogo = Boolean(logoDataUrl);

  const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  ${hasLogo ? '<Default Extension="png" ContentType="image/png"/>' : ''}
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`;

  const rootRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

  const docRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  ${hasLogo ? '<Relationship Id="rIdLogo" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/logo.png"/>' : ''}
</Relationships>`;

  const bodyXml = [
    hasLogo ? logoDrawingXml('rIdLogo') : '',
    pXml('CONSTRUCT PRO — CONSTRUCTION PROJECT & EXPENSE MANAGEMENT', { bold: true, size: 18, color: '0E7490', spaceBefore: 0, spaceAfter: 40 }),
    pXml(title, { bold: true, size: 32, color: '172B4D', spaceBefore: 20, spaceAfter: 60 }),
    subtitle ? pXml(subtitle, { size: 18, color: '64748B', spaceBefore: 0, spaceAfter: 160, borderBottom: true }) : '',
    ...bodyParagraphsAndTables,
  ].join('\n');

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <w:body>
    ${bodyXml}
    <w:sectPr>
      <w:pgSz w:w="12240" w:h="15840"/>
      <w:pgMar w:top="1080" w:right="1080" w:bottom="1080" w:left="1080"/>
    </w:sectPr>
  </w:body>
</w:document>`;

  zip.file('[Content_Types].xml', contentTypes);
  zip.folder('_rels').file('.rels', rootRels);
  const wordDir = zip.folder('word');
  wordDir.folder('_rels').file('document.xml.rels', docRels);
  if (hasLogo) {
    wordDir.folder('media').file('logo.png', dataUrlToBytes(logoDataUrl));
  }
  wordDir.file('document.xml', documentXml);

  const u8 = await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
  return new Blob([u8], {
    type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  });
}

export async function generateWordReport(dataset, t, { download = true } = {}) {
  const parts = [];
  const projLabel = (pid) => {
    const p = dataset.projectMap.get(pid);
    return p ? p.houseNumber : '—';
  };

  parts.push(
    pXml('PROJECT & CLIENT INFORMATION', { bold: true, size: 22, color: '172B4D', spaceBefore: 120, spaceAfter: 60, borderBottom: true })
  );
  const infoRows = [
    ['Project / House #', `${dataset.project.houseNumber} — ${dataset.project.name}`],
    ['Client Name', dataset.project.clientName],
    ...(dataset.includeClientContact && dataset.project.clientPhone ? [['Client Phone', dataset.project.clientPhone]] : []),
    ['Location / Phase', [dataset.project.phaseBlock, dataset.project.location].filter(Boolean).join(', ') || '—'],
    ['Reporting Period', dataset.periodLabel],
    ['Generated On', formatDateTime(dataset.generatedAt)],
  ];
  parts.push(tableXml(['Field', 'Details'], infoRows, { headerFill: '0E7490' }));

  parts.push(
    pXml('FINANCIAL SUMMARY', { bold: true, size: 22, color: '172B4D', spaceBefore: 120, spaceAfter: 60, borderBottom: true })
  );
  const sumRows = [
    ['Materials & Supplies', `${dataset.materials.length} purchase(s)`, formatPKR(dataset.totals.totalMaterials)],
    ['Labour Cost / Payments', `${dataset.payments.length} payment(s)`, formatPKR(dataset.totals.totalLabour)],
    ['Daily Site Expenses', `${dataset.expenses.length} record(s)`, formatPKR(dataset.totals.totalExpenses)],
    ['Fees, Approvals & Documentation', `${(dataset.fees || []).length} record(s) (Paid: ${formatPKR(dataset.totals.totalFeesPaid || 0)})`, formatPKR(dataset.totals.totalFees || 0)],
    { __total: true, cells: ['GRAND TOTAL EXPENDITURE', '', formatPKR(dataset.totals.grandTotal)] },
    ['Estimated Project Budget', '', formatPKR(dataset.totals.estimatedBudget)],
    [dataset.totals.remainingBudget < 0 ? 'Over Budget' : 'Remaining Budget', '', formatPKR(Math.abs(dataset.totals.remainingBudget))],
  ];
  parts.push(tableXml(['Category', 'Volume', 'Amount (PKR)'], sumRows, { headerFill: '172B4D', rightCols: [2] }));

  if (dataset.isPortfolio && dataset.projectSummaries.length) {
    parts.push(
      pXml('PROJECTS BREAKDOWN', { bold: true, size: 22, color: '172B4D', spaceBefore: 120, spaceAfter: 60, borderBottom: true })
    );
    const pRows = dataset.projectSummaries.map((pf) => [
      `${pf.project.houseNumber} — ${pf.project.name}`,
      pf.project.clientName,
      formatPKR(pf.estimatedBudget),
      formatPKR(pf.totalExpenditure),
      formatPKR(pf.remainingBudget),
    ]);
    parts.push(tableXml(['Project', 'Client', 'Budget', 'Total Spend', 'Remaining'], pRows, { headerFill: '0E7490', rightCols: [2, 3, 4] }));
  }

  if (dataset.materials.length) {
    parts.push(
      pXml('ITEMIZED MATERIAL PURCHASES', { bold: true, size: 22, color: '172B4D', spaceBefore: 120, spaceAfter: 60, borderBottom: true })
    );
    const matRows = dataset.materials.map((m) => [
      formatDate(m.purchaseDate),
      ...(dataset.isPortfolio ? [projLabel(m.projectId)] : []),
      m.name,
      `${m.quantity} ${m.unit}`,
      formatPKR(m.unitPrice),
      m.supplier || '—',
      dataset.receiptRef(m.attachmentId),
      formatPKR(m.totalPrice),
    ]);
    matRows.push({
      __total: true,
      cells: [
        'Materials Total',
        ...(dataset.isPortfolio ? [''] : []),
        '',
        '',
        '',
        '',
        '',
        formatPKR(dataset.totals.totalMaterials),
      ],
    });
    parts.push(
      tableXml(
        ['Date', ...(dataset.isPortfolio ? ['Project'] : []), 'Material', 'Qty', 'Unit Price', 'Supplier', 'Receipt Ref', 'Total (PKR)'],
        matRows,
        { headerFill: '0E7490', rightCols: dataset.isPortfolio ? [4, 7] : [3, 6] }
      )
    );
  }

  if (dataset.workerSummaries.length) {
    parts.push(
      pXml('LABOUR WORKER SUMMARY', { bold: true, size: 22, color: '172B4D', spaceBefore: 120, spaceAfter: 60, borderBottom: true })
    );
    const wRows = dataset.workerSummaries.map((ws) => [
      ws.worker.name,
      ws.worker.designation,
      `${ws.worker.workingDays || 0} days`,
      formatPKR(ws.totalLabourCost),
      formatPKR(ws.totalPaid),
      formatPKR(ws.outstandingBalance),
    ]);
    parts.push(tableXml(['Worker', 'Designation', 'Days', 'Total Cost', 'Paid', 'Balance'], wRows, { headerFill: '172B4D', rightCols: [3, 4, 5] }));
  }

  if (dataset.payments.length) {
    parts.push(
      pXml('LABOUR PAYMENTS LOG', { bold: true, size: 22, color: '172B4D', spaceBefore: 120, spaceAfter: 60, borderBottom: true })
    );
    const payRows = dataset.payments.map((p) => {
      const w = dataset.workerMap.get(p.workerId);
      return [
        formatDate(p.paymentDate),
        w ? w.name : '—',
        p.paymentType || 'wage',
        p.paymentMethod || p.method || 'cash',
        dataset.receiptRef(p.attachmentId),
        formatPKR(p.amount),
      ];
    });
    payRows.push({ __total: true, cells: ['Payments Total', '', '', '', '', formatPKR(dataset.totals.totalPaymentsInPeriod)] });
    parts.push(tableXml(['Date', 'Worker', 'Type', 'Method', 'Receipt Ref', 'Amount (PKR)'], payRows, { headerFill: '0E7490', rightCols: [5] }));
  }

  if (dataset.expenses.length) {
    parts.push(
      pXml('DAILY SITE EXPENSES', { bold: true, size: 22, color: '172B4D', spaceBefore: 120, spaceAfter: 60, borderBottom: true })
    );
    const expRows = dataset.expenses.map((e) => [
      formatDate(e.date),
      t ? t(`exp_${e.category}`) : e.category,
      e.description,
      e.paymentMethod || e.method || 'cash',
      dataset.receiptRef(e.attachmentId),
      formatPKR(e.amount),
    ]);
    expRows.push({ __total: true, cells: ['Daily Expenses Total', '', '', '', '', formatPKR(dataset.totals.totalExpenses)] });
    parts.push(tableXml(['Date', 'Category', 'Description', 'Method', 'Receipt Ref', 'Amount (PKR)'], expRows, { headerFill: '172B4D', rightCols: [5] }));
  }

  if ((dataset.fees || []).length) {
    parts.push(
      pXml('FEES, APPROVALS & DOCUMENTATION EXPENSES', { bold: true, size: 22, color: '172B4D', spaceBefore: 120, spaceAfter: 60, borderBottom: true })
    );
    const feeRows = dataset.fees.map((f) => {
      const auth = f.authority === 'other' && f.customAuthorityName ? f.customAuthorityName : (t ? t(`feeAuth_${f.authority}`) : f.authority);
      const cat = t ? t(`feeCat_${f.category}`) : f.category;
      return [
        formatDate(f.paymentDate),
        `${cat} (${auth})`,
        `${f.description}${f.challanNumber ? ` · Challan: ${f.challanNumber}` : ''}`,
        `${f.paymentStatus} · ${f.depositType || 'non_refundable'}`,
        formatPKR(f.paidAmount),
        formatPKR(f.remainingBalance),
        formatPKR(f.amount),
      ];
    });
    feeRows.push({
      __total: true,
      cells: [
        'Fees & Docs Total',
        '',
        '',
        '',
        formatPKR(dataset.totals.totalFeesPaid || 0),
        formatPKR(dataset.totals.totalFeesRemaining || 0),
        formatPKR(dataset.totals.totalFees || 0),
      ],
    });
    parts.push(
      tableXml(['Date', 'Category & Authority', 'Purpose / Challan', 'Status / Deposit', 'Paid', 'Balance', 'Total (PKR)'], feeRows, {
        headerFill: '0E7490',
        rightCols: [4, 5, 6],
      })
    );
  }

  parts.push(
    pXml('Client Verification & Sign-Off: Verified directly from recorded site entries in CONSTRUCT PRO.', {
      size: 16,
      color: '64748B',
      spaceBefore: 160,
      spaceAfter: 40,
    })
  );

  const blob = await buildDocxBlob({
    title: 'Client Construction Expense Statement',
    subtitle: `${dataset.project.houseNumber} — ${dataset.project.name} | Period: ${dataset.periodLabel}`,
    bodyParagraphsAndTables: parts,
  });

  const filename = `${safeFilename(dataset.project.houseNumber)}_${safeFilename(dataset.scope)}_statement_${new Date().toISOString().slice(0, 10)}.docx`;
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

export { pXml, tableXml };
