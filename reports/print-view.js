/* ==========================================================================
   CONSTRUCT PRO — Print-Friendly Statement, Bill & Voucher Sheet Controller
   ========================================================================== */

import { escapeHtml, formatDate, formatDateTime, formatPKR } from '../utils/formatters.js';

export function printStructuredSheet({
  title = 'CONSTRUCT PRO Document',
  subtitle = '',
  refNo = '',
  metaRows = [],
  tableHeaders = [],
  tableRows = [],
  totalsRow = null,
  customFields = [],
  footerNote = 'Generated locally from CONSTRUCT PRO — Offline Construction Management Software',
} = {}) {
  let sheet = document.getElementById('cp-print-sheet');
  if (!sheet) {
    sheet = document.createElement('div');
    sheet.id = 'cp-print-sheet';
    document.body.appendChild(sheet);
  }

  sheet.innerHTML = `
    <div style="font-family:system-ui,-apple-system,sans-serif;color:#0F172A;padding:10px 0;">
      <div style="display:flex;justify-content:space-between;align-items:flex-start;border-bottom:3px solid #172B4D;padding-bottom:12px;margin-bottom:14px;">
        <div style="display:flex;align-items:center;gap:12px;">
          <img src="./assets/logo/logo-mark-sm.png" alt="Logo" style="width:44px;height:44px;" />
          <div>
            <div style="font-size:16pt;font-weight:800;color:#172B4D;">CONSTRUCT PRO</div>
            <div style="font-size:9pt;color:#475569;">Manage Your Builds Easily · ${escapeHtml(title)}</div>
          </div>
        </div>
        <div style="text-align:right;font-size:9pt;color:#475569;">
          ${refNo ? `<div><strong>Ref #:</strong> ${escapeHtml(refNo)}</div>` : ''}
          <div><strong>Printed:</strong> ${escapeHtml(formatDateTime(new Date().toISOString()))}</div>
        </div>
      </div>

      ${subtitle ? `<div style="font-size:12pt;font-weight:700;color:#172B4D;margin-bottom:10px;">${escapeHtml(subtitle)}</div>` : ''}

      ${
        metaRows.length
          ? `<table style="width:100%;border-collapse:collapse;margin-bottom:14px;font-size:9.5pt;">
              <tbody>
                ${metaRows
                  .map(
                    ([k, v]) => `
                  <tr>
                    <td style="padding:5px 8px;border:1px solid #CBD5E1;background:#F8FAFC;font-weight:700;width:30%;">${escapeHtml(k)}</td>
                    <td style="padding:5px 8px;border:1px solid #CBD5E1;">${escapeHtml(v)}</td>
                  </tr>
                `
                  )
                  .join('')}
              </tbody>
            </table>`
          : ''
      }

      ${
        customFields?.length
          ? `<div style="margin-bottom:12px;font-size:9pt;">
              <strong>Custom Fields:</strong> ${customFields.map((f) => `${escapeHtml(f.label)}: ${escapeHtml(f.value)}`).join(' · ')}
            </div>`
          : ''
      }

      ${
        tableHeaders.length
          ? `<table style="width:100%;border-collapse:collapse;margin-bottom:16px;font-size:9.5pt;">
              <thead>
                <tr>
                  ${tableHeaders.map((h) => `<th style="padding:6px 8px;background:#172B4D;color:#FFFFFF;text-align:left;border:1px solid #172B4D;">${escapeHtml(h)}</th>`).join('')}
                </tr>
              </thead>
              <tbody>
                ${tableRows
                  .map(
                    (row) => `
                  <tr>
                    ${row.map((c) => `<td style="padding:6px 8px;border:1px solid #CBD5E1;">${escapeHtml(c)}</td>`).join('')}
                  </tr>
                `
                  )
                  .join('')}
                ${
                  totalsRow
                    ? `<tr style="background:#FEF3C7;font-weight:700;">
                        ${totalsRow.map((c) => `<td style="padding:7px 8px;border:1px solid #172B4D;">${escapeHtml(c)}</td>`).join('')}
                      </tr>`
                    : ''
                }
              </tbody>
            </table>`
          : ''
      }

      <div style="display:flex;justify-content:space-between;margin-top:34px;font-size:9pt;color:#475569;">
        <div>Prepared By: _______________________</div>
        <div>Verified / Approved By: _______________________</div>
      </div>
      <div style="margin-top:16px;font-size:8pt;color:#64748B;border-top:1px solid #E2E8F0;padding-top:6px;">
        ${escapeHtml(footerNote)}
      </div>
    </div>
  `;

  document.body.classList.add('cp-printing-sheet');
  const cleanup = () => {
    document.body.classList.remove('cp-printing-sheet');
  };
  window.addEventListener('afterprint', cleanup, { once: true });
  try {
    window.print();
  } finally {
    setTimeout(cleanup, 1200);
  }
}

export function printMaterialVoucher(m, project, t) {
  printStructuredSheet({
    title: 'Material Purchase Voucher',
    subtitle: `${project ? `${project.houseNumber} — ${project.name}` : 'Material Bill'}`,
    refNo: m.refNo || m.id,
    metaRows: [
      ['Purchase Date', formatDate(m.purchaseDate)],
      ['Material Name', m.name],
      ['Category', t ? t(`cat_${m.category}`) : m.category],
      ['Supplier / Vendor', m.supplier || '—'],
      ['Bill / Invoice #', m.billNumber || '—'],
      ['Payment Status', `${String(m.paymentStatus || 'paid').toUpperCase()} (Paid: ${formatPKR(m.paidAmount)})`],
      ['Notes', m.notes || m.description || '—'],
    ],
    tableHeaders: ['Item', 'Quantity', 'Unit Price', 'Total Amount (PKR)'],
    tableRows: [[m.name, `${m.quantity} ${m.unit}`, formatPKR(m.unitPrice), formatPKR(m.totalPrice)]],
    totalsRow: ['GRAND TOTAL', '', '', formatPKR(m.totalPrice)],
    customFields: m.customFields || [],
  });
}

export function printPaymentVoucher(pay, worker, project) {
  printStructuredSheet({
    title: 'Labour Payment Receipt Voucher',
    subtitle: project ? `${project.houseNumber} — ${project.name}` : 'Labour Payout',
    refNo: pay.refNo || pay.id,
    metaRows: [
      ['Payment Date', formatDate(pay.paymentDate)],
      ['Worker Name', worker ? `${worker.name} (${worker.designation})` : '—'],
      ['Payment Type', String(pay.paymentType || 'wage').toUpperCase()],
      ['Payment Method', pay.paymentMethod || pay.method || 'cash'],
      ['Description', pay.description || '—'],
    ],
    tableHeaders: ['Description', 'Type', 'Method', 'Amount Paid (PKR)'],
    tableRows: [[pay.description || 'Worker Payment', pay.paymentType, pay.paymentMethod || 'cash', formatPKR(pay.amount)]],
    totalsRow: ['TOTAL PAID', '', '', formatPKR(pay.amount)],
    customFields: pay.customFields || [],
  });
}

export function printExpenseVoucher(exp, project, t) {
  printStructuredSheet({
    title: 'Daily Site Expense Voucher',
    subtitle: project ? `${project.houseNumber} — ${project.name}` : 'Site Expense',
    refNo: exp.refNo || exp.id,
    metaRows: [
      ['Expense Date', formatDate(exp.date)],
      ['Category', t ? t(`exp_${exp.category}`) : exp.category],
      ['Description', exp.description],
      ['Payment Method', exp.paymentMethod || 'cash'],
      ['Notes', exp.notes || '—'],
    ],
    tableHeaders: ['Date', 'Category', 'Description', 'Amount (PKR)'],
    tableRows: [[formatDate(exp.date), t ? t(`exp_${exp.category}`) : exp.category, exp.description, formatPKR(exp.amount)]],
    totalsRow: ['TOTAL EXPENSE', '', '', formatPKR(exp.amount)],
    customFields: exp.customFields || [],
  });
}

export function printFeeVoucher(fee, feePayments = [], project, { categoryLabel, authorityLabel, depositLabel, t } = {}) {
  const paidSum = Number(fee.paidAmount ?? 0);
  const remSum = Number(fee.remainingBalance ?? Math.max(0, Number(fee.amount || 0) - paidSum));
  const authDisplay = fee.authority === 'other' && fee.customAuthorityName
    ? fee.customAuthorityName
    : (authorityLabel || fee.authority || '—');

  const paymentRows = (feePayments || []).length
    ? feePayments.map((fp) => [
        formatDate(fp.paymentDate),
        fp.refNo || '—',
        fp.paymentMethod || 'cash',
        fp.paidTo || fee.paidTo || '—',
        fp.notes || 'Fee Payment',
        formatPKR(fp.amount),
      ])
    : [[formatDate(fee.paymentDate), fee.challanNumber || '—', fee.paymentMethod || 'cash', fee.paidTo || '—', 'Scheduled / Pending', formatPKR(paidSum)]];

  printStructuredSheet({
    title: 'Fees, Approvals & Documentation Voucher',
    subtitle: project ? `${project.houseNumber} — ${project.name} (Client: ${project.clientName || '—'})` : 'Fee & Approval Voucher',
    refNo: fee.refNo || fee.id,
    metaRows: [
      ['Project / House #', project ? `${project.houseNumber} — ${project.name}` : '—'],
      ['Fee Category', categoryLabel || fee.category],
      ['Authority / Department', authDisplay],
      ['Paid To / Department Name', fee.paidTo || '—'],
      ['Receipt / Challan #', fee.challanNumber || '—'],
      ['Description / Purpose', fee.description],
      ['Deposit Classification', depositLabel || fee.depositType || 'non_refundable'],
      ...(fee.depositType === 'refunded' ? [['Refund Date / Amount', `${formatDate(fee.refundDate)} · ${formatPKR(fee.refundAmount)}`]] : []),
      ['Total Fee / Paid / Remaining', `${formatPKR(fee.amount)} / ${formatPKR(paidSum)} / ${formatPKR(remSum)}`],
      ['Notes', fee.notes || '—'],
    ],
    tableHeaders: ['Payment Date', 'Ref #', 'Method', 'Paid To', 'Notes', 'Amount (PKR)'],
    tableRows: paymentRows,
    totalsRow: ['TOTAL FEE / PAID / BALANCE', formatPKR(fee.amount), '', 'Paid:', formatPKR(paidSum), `Bal: ${formatPKR(remSum)}`],
    customFields: fee.customFields || [],
  });
}

