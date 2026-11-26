/* ==========================================================================
   CONSTRUCT PRO — Stage 11: WhatsApp-Readable PNG/JPEG Image Report Card
   ========================================================================== */

import { formatDate, formatPKR, todayISO } from '../utils/formatters.js';
import { getBrandLogoDataUrl } from './report-data.js';

function drawRoundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(x, y, w, h, r);
    return;
  }
  const rad = Math.min(r, w / 2, h / 2);
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

export async function generateImageReport(report, { t, format = 'png' } = {}) {
  const p = report.project;
  const logoDataUrl = await getBrandLogoDataUrl();

  // Gather up to 12 most recent transactions for crisp WhatsApp mobile readability
  const rows = [];
  report.materials.forEach((m) => rows.push({ date: m.purchaseDate, cat: 'Material', title: m.name, amt: m.totalPrice }));
  report.payments.forEach((pay) => {
    const w = report.workerMap.get(pay.workerId);
    rows.push({ date: pay.paymentDate, cat: 'Labour', title: w ? `${w.name} (${pay.paymentType})` : 'Worker Payment', amt: pay.amount });
  });
  report.expenses.forEach((e) => rows.push({ date: e.date, cat: 'Expense', title: e.description, amt: e.amount }));
  (report.fees || []).forEach((f) => rows.push({ date: f.paymentDate, cat: 'Fee/Doc', title: f.description, amt: f.amount }));
  rows.sort((a, b) => (b.date || '').localeCompare(a.date || ''));

  const visibleRows = rows.slice(0, 12);
  const width = 1200;
  const tableBlockHeight = visibleRows.length ? 90 + visibleRows.length * 52 + (rows.length > 12 ? 44 : 0) : 110;
  const height = 610 + tableBlockHeight + 80;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  // Crisp Light Canvas Surface
  ctx.fillStyle = '#F5F7FB';
  ctx.fillRect(0, 0, width, height);

  // Header Banner
  const hdrGrad = ctx.createLinearGradient(0, 0, width, 160);
  hdrGrad.addColorStop(0, '#172B4D');
  hdrGrad.addColorStop(1, '#1E3A8A');
  ctx.fillStyle = hdrGrad;
  ctx.fillRect(0, 0, width, 165);
  ctx.fillStyle = '#0D9488';
  ctx.fillRect(0, 165, width, 6);

  if (logoDataUrl) {
    const img = await new Promise((res) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = () => res(null);
      i.src = logoDataUrl;
    });
    if (img) {
      ctx.fillStyle = '#FFFFFF';
      drawRoundRect(ctx, 48, 34, 96, 96, 18);
      ctx.fill();
      ctx.drawImage(img, 58, 44, 76, 76);
    }
  }

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 34px system-ui, -apple-system, sans-serif';
  ctx.fillText('CONSTRUCT PRO', 166, 74);
  ctx.fillStyle = '#CBD5E1';
  ctx.font = '600 18px system-ui, -apple-system, sans-serif';
  ctx.fillText(`${t('tagline')} · ${t('reportsTitle')}`, 166, 108);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 20px system-ui, sans-serif';
  ctx.fillText(report.periodLabel, width - 48, 74);
  ctx.fillStyle = '#93C5FD';
  ctx.font = '600 16px system-ui, sans-serif';
  ctx.fillText(`${t('date')}: ${formatDate(todayISO())}`, width - 48, 106);
  ctx.textAlign = 'left';

  // Project Summary Card
  ctx.fillStyle = '#FFFFFF';
  drawRoundRect(ctx, 48, 200, width - 96, 128, 16);
  ctx.fill();
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = '#172B4D';
  ctx.font = '800 28px system-ui, sans-serif';
  ctx.fillText(`${p.houseNumber} — ${p.name}`, 76, 250);
  ctx.fillStyle = '#475569';
  ctx.font = '600 18px system-ui, sans-serif';
  const contactPart = report.includeClientContact && p.clientPhone ? ` (${p.clientPhone})` : '';
  ctx.fillText(`${t('clientName')}: ${p.clientName}${contactPart}   |   ${t('location')}: ${[p.phaseBlock, p.location].filter(Boolean).join(', ') || '—'}`, 76, 292);

  // 5 KPI Cards (Materials, Labour, Expenses, Fees & Docs, Grand Total)
  const kpis = [
    { label: t('materials'), val: formatPKR(report.totals.totalMaterials, { compact: true }), color: '#2563EB' },
    { label: t('labour'), val: formatPKR(report.totals.totalLabour, { compact: true }), color: '#0D9488' },
    { label: t('expenses'), val: formatPKR(report.totals.totalExpenses, { compact: true }), color: '#F59E0B' },
    { label: t('fees'), val: formatPKR(report.totals.totalFees || 0, { compact: true }), color: '#7C3AED' },
    { label: t('grandTotal'), val: formatPKR(report.totals.grandTotal, { compact: true }), color: '#172B4D' },
  ];

  const cardW = (width - 96 - 56) / 5;
  kpis.forEach((k, idx) => {
    const x = 48 + idx * (cardW + 14);
    const y = 354;
    ctx.fillStyle = '#FFFFFF';
    drawRoundRect(ctx, x, y, cardW, 124, 14);
    ctx.fill();
    ctx.strokeStyle = '#E2E8F0';
    ctx.stroke();

    ctx.fillStyle = k.color;
    ctx.fillRect(x + 1, y + 1, cardW - 2, 7);

    ctx.fillStyle = '#64748B';
    ctx.font = '700 15px system-ui, sans-serif';
    ctx.fillText(k.label, x + 14, y + 46);

    ctx.fillStyle = '#172033';
    ctx.font = '800 22px system-ui, sans-serif';
    ctx.fillText(k.val, x + 14, y + 92);
  });

  // Budget strip
  ctx.fillStyle = '#172B4D';
  drawRoundRect(ctx, 48, 502, width - 96, 62, 12);
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 20px system-ui, sans-serif';
  ctx.fillText(`${t('estimatedBudget')}: ${formatPKR(report.totals.estimatedBudget)}`, 76, 540);
  ctx.textAlign = 'right';
  ctx.fillStyle = report.totals.remainingBudget < 0 ? '#FCA5A5' : '#5EEAD4';
  ctx.fillText(`${t('remainingBudget')}: ${formatPKR(report.totals.remainingBudget)}`, width - 76, 540);
  ctx.textAlign = 'left';

  // Transactions Table Card
  const ty = 590;
  ctx.fillStyle = '#FFFFFF';
  drawRoundRect(ctx, 48, ty, width - 96, tableBlockHeight, 16);
  ctx.fill();
  ctx.strokeStyle = '#E2E8F0';
  ctx.stroke();

  ctx.fillStyle = '#172B4D';
  ctx.font = '800 21px system-ui, sans-serif';
  ctx.fillText(`${t('recentTransactions')} (${rows.length})`, 76, ty + 48);

  if (!visibleRows.length) {
    ctx.fillStyle = '#64748B';
    ctx.font = '600 18px system-ui, sans-serif';
    ctx.fillText('No transactions recorded in selected reporting period.', 76, ty + 88);
  } else {
    visibleRows.forEach((row, idx) => {
      const ry = ty + 76 + idx * 52;
      if (idx % 2 === 0) {
        ctx.fillStyle = '#F8FAFC';
        ctx.fillRect(68, ry, width - 136, 48);
      }
      ctx.fillStyle = '#64748B';
      ctx.font = '600 17px system-ui, sans-serif';
      ctx.fillText(formatDate(row.date), 84, ry + 31);

      ctx.fillStyle = row.cat === 'Material' ? '#2563EB' : row.cat === 'Labour' ? '#0D9488' : row.cat === 'Fee/Doc' ? '#7C3AED' : '#D97706';
      ctx.font = '700 17px system-ui, sans-serif';
      ctx.fillText(row.cat, 240, ry + 31);

      ctx.fillStyle = '#172033';
      ctx.font = '600 18px system-ui, sans-serif';
      const maxTitle = row.title.length > 44 ? `${row.title.slice(0, 41)}...` : row.title;
      ctx.fillText(maxTitle, 360, ry + 31);

      ctx.textAlign = 'right';
      ctx.font = '700 19px system-ui, sans-serif';
      ctx.fillText(formatPKR(row.amt), width - 84, ry + 31);
      ctx.textAlign = 'left';
    });

    if (rows.length > 12) {
      ctx.fillStyle = '#64748B';
      ctx.font = '600 16px system-ui, sans-serif';
      ctx.fillText(`+ ${rows.length - 12} more entries included in PDF / Excel exports.`, 84, ty + 76 + visibleRows.length * 52 + 26);
    }
  }

  // Footer
  ctx.fillStyle = '#64748B';
  ctx.font = '600 16px system-ui, sans-serif';
  ctx.fillText('CONSTRUCT PRO — Local Device Construction Accounting · Zero External Cloud', 48, height - 30);

  const mimeType = format === 'jpeg' ? 'image/jpeg' : 'image/png';
  const ext = format === 'jpeg' ? 'jpg' : 'png';
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, mimeType, 0.92));
  const slug = p.houseNumber.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  return { blob, filename: `construct-pro-summary-${slug}-${todayISO()}.${ext}`, mimeType };
}
