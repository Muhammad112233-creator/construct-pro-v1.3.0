/* ==========================================================================
   CONSTRUCT PRO — High-DPI Offline Canvas Financial Charts
   ========================================================================== */

import { formatPKR } from '../utils/formatters.js';

function prepCanvas(canvas) {
  const rect = canvas.parentElement.getBoundingClientRect();
  const width = Math.max(280, Math.floor(rect.width || 560));
  const height = Math.max(220, Math.floor(rect.height || 280));
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = width * dpr;
  canvas.height = height * dpr;
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { ctx, width, height };
}

function getThemeColors() {
  const styles = getComputedStyle(document.documentElement);
  return {
    text: styles.getPropertyValue('--text-secondary').trim() || '#475569',
    muted: styles.getPropertyValue('--text-muted').trim() || '#64748B',
    grid: styles.getPropertyValue('--border-color').trim() || '#E2E8F0',
    surface: styles.getPropertyValue('--bg-surface').trim() || '#FFFFFF',
    blue: '#2563EB',
    teal: '#0D9488',
    amber: '#F59E0B',
    violet: '#7C3AED',
    navy: '#172B4D',
  };
}

function formatAxisCompact(val) {
  if (val >= 10000000) return `${(val / 10000000).toFixed(1)}Cr`;
  if (val >= 100000) return `${(val / 100000).toFixed(1)}L`;
  if (val >= 1000) return `${Math.round(val / 1000)}K`;
  return String(Math.round(val));
}

export function renderMonthlyBarChart(canvas, series = []) {
  if (!canvas) return;
  const { ctx, width, height } = prepCanvas(canvas);
  const colors = getThemeColors();
  ctx.clearRect(0, 0, width, height);

  const pad = { top: 24, right: 16, bottom: 34, left: 52 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const maxVal = Math.max(10000, ...series.map((d) => d.total || 0)) * 1.15;

  // Gridlines & Y labels
  ctx.font = '600 11px system-ui, sans-serif';
  ctx.textBaseline = 'middle';
  for (let i = 0; i <= 4; i++) {
    const ratio = i / 4;
    const y = pad.top + plotH - ratio * plotH;
    ctx.strokeStyle = colors.grid;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(pad.left, y);
    ctx.lineTo(width - pad.right, y);
    ctx.stroke();

    ctx.fillStyle = colors.muted;
    ctx.textAlign = 'right';
    ctx.fillText(formatAxisCompact(maxVal * ratio), pad.left - 8, y);
  }

  if (!series.length) return;
  const count = series.length;
  const slotW = plotW / count;
  const barW = Math.min(34, Math.max(12, slotW * 0.56));

  series.forEach((item, idx) => {
    const x = pad.left + idx * slotW + (slotW - barW) / 2;
    let yCursor = pad.top + plotH;

    const segments = [
      { val: item.materials || 0, color: colors.blue },
      { val: item.labour || 0, color: colors.teal },
      { val: item.expenses || 0, color: colors.amber },
      { val: item.fees || 0, color: colors.violet },
    ];

    segments.forEach((seg) => {
      if (seg.val <= 0) return;
      const segH = (seg.val / maxVal) * plotH;
      yCursor -= segH;
      ctx.fillStyle = seg.color;
      ctx.beginPath();
      ctx.roundRect ? ctx.roundRect(x, yCursor, barW, segH, 3) : ctx.rect(x, yCursor, barW, segH);
      ctx.fill();
    });

    // Month label
    const [yr, mo] = item.month.split('-');
    const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const label = `${monthNames[Number(mo) - 1] || mo} ${yr.slice(2)}`;
    ctx.fillStyle = colors.text;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(label, x + barW / 2, pad.top + plotH + 10);
  });
}

export function renderDonutChart(canvas, slices = [], { centerLabel = 'Total', centerValue = 'Rs. 0' } = {}) {
  if (!canvas) return;
  const { ctx, width, height } = prepCanvas(canvas);
  const colors = getThemeColors();
  ctx.clearRect(0, 0, width, height);

  const cx = width / 2;
  const cy = height / 2;
  const radius = Math.min(width, height) * 0.36;
  const lineWidth = Math.max(22, radius * 0.36);

  const total = slices.reduce((s, item) => s + Math.max(0, item.value || 0), 0);

  if (total <= 0) {
    ctx.strokeStyle = colors.grid;
    ctx.lineWidth = lineWidth;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.stroke();
  } else {
    let startAngle = -Math.PI / 2;
    slices.forEach((slice) => {
      const val = Math.max(0, slice.value || 0);
      if (val <= 0) return;
      const sweep = (val / total) * Math.PI * 2;
      ctx.strokeStyle = slice.color;
      ctx.lineWidth = lineWidth;
      ctx.lineCap = 'butt';
      ctx.beginPath();
      ctx.arc(cx, cy, radius, startAngle, startAngle + sweep - (slices.filter((s) => s.value > 0).length > 1 ? 0.03 : 0));
      ctx.stroke();
      startAngle += sweep;
    });
  }

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = colors.muted;
  ctx.font = '600 11px system-ui, sans-serif';
  ctx.fillText(centerLabel, cx, cy - 11);

  ctx.fillStyle = colors.text;
  ctx.font = '800 14px system-ui, sans-serif';
  ctx.fillText(centerValue, cx, cy + 9);
}

export function renderProjectComparisonChart(canvas, projectSummaries = [], { emptyLabel = 'No projects to compare yet', maxLabel = 'Scale Max' } = {}) {
  if (!canvas) return;
  const { ctx, width, height } = prepCanvas(canvas);
  const colors = getThemeColors();
  ctx.clearRect(0, 0, width, height);

  const items = projectSummaries.slice(0, 8);
  if (!items.length) {
    ctx.fillStyle = colors.muted;
    ctx.font = '600 13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(emptyLabel, width / 2, height / 2);
    return;
  }

  const pad = { top: 18, right: 20, bottom: 26, left: 118 };
  const plotW = Math.max(80, width - pad.left - pad.right);
  const plotH = height - pad.top - pad.bottom;
  const maxVal = Math.max(100000, ...items.map((p) => Math.max(p.estimatedBudget, p.totalExpenditure))) * 1.1;

  const rowH = plotH / items.length;
  const barH = Math.min(12, Math.max(7, rowH * 0.28));

  items.forEach((pf, idx) => {
    const yCenter = pad.top + idx * rowH + rowH / 2;
    const label = `${pf.project.houseNumber}`.slice(0, 16);

    ctx.fillStyle = colors.text;
    ctx.font = '600 11px system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, pad.left - 10, yCenter);

    const budgetW = (pf.estimatedBudget / maxVal) * plotW;
    const spendW = (pf.totalExpenditure / maxVal) * plotW;

    ctx.fillStyle = 'rgba(148, 163, 184, 0.32)';
    ctx.fillRect(pad.left, yCenter - barH - 1, budgetW, barH);

    ctx.fillStyle = pf.totalExpenditure > pf.estimatedBudget ? '#EF4444' : colors.blue;
    ctx.fillRect(pad.left, yCenter + 1, spendW, barH);
  });

  ctx.fillStyle = colors.muted;
  ctx.font = '600 10px system-ui, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(`${maxLabel}: ${formatPKR(maxVal, { compact: true })}`, width - pad.right, height - 10);
}
