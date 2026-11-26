/* ==========================================================================
   CONSTRUCT PRO — Formatting, Sanitizing & Date Utilities
   ========================================================================== */

export function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function roundMoney(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  return Math.round((num + Number.EPSILON) * 100) / 100;
}

export function formatPKR(amount, { showDecimals = false, compact = false } = {}) {
  const num = roundMoney(amount);
  const abs = Math.abs(num);
  const sign = num < 0 ? '-' : '';

  if (compact && abs >= 10000000) {
    return `${sign}Rs. ${(abs / 10000000).toFixed(2)} Cr`;
  }
  if (compact && abs >= 100000) {
    return `${sign}Rs. ${(abs / 100000).toFixed(2)} Lac`;
  }

  const hasFraction = Math.abs(abs - Math.round(abs)) > 0.001;
  const formatted = abs.toLocaleString('en-US', {
    minimumFractionDigits: showDecimals || hasFraction ? 2 : 0,
    maximumFractionDigits: showDecimals || hasFraction ? 2 : 0,
  });
  return `${sign}Rs. ${formatted}`;
}

export function formatNumber(num, maxDecimals = 2) {
  const val = Number(num);
  if (!Number.isFinite(val)) return '0';
  return val.toLocaleString('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: maxDecimals,
  });
}

export function todayISO() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatDate(iso, lang = 'en') {
  if (!iso) return '—';
  const dateObj = iso.length === 10 ? new Date(`${iso}T00:00:00`) : new Date(iso);
  if (Number.isNaN(dateObj.getTime())) return escapeHtml(iso);
  try {
    return dateObj.toLocaleDateString(lang === 'ur' ? 'ur-PK' : 'en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return iso;
  }
}

export function formatDateTime(iso, lang = 'en') {
  if (!iso) return '—';
  const dateObj = new Date(iso);
  if (Number.isNaN(dateObj.getTime())) return escapeHtml(iso);
  try {
    return dateObj.toLocaleString(lang === 'ur' ? 'ur-PK' : 'en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

export function formatBytes(bytes) {
  const b = Number(bytes || 0);
  if (b <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const idx = Math.min(units.length - 1, Math.floor(Math.log(b) / Math.log(1024)));
  const val = b / (1024 ** idx);
  return `${val >= 100 || idx === 0 ? Math.round(val) : val.toFixed(2)} ${units[idx]}`;
}

export function generateId(prefix = 'id') {
  const rand = typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID().slice(0, 8)
    : Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

export function generateRefNo(prefix = 'CP') {
  const d = new Date();
  const yymm = `${String(d.getFullYear()).slice(-2)}${String(d.getMonth() + 1).padStart(2, '0')}`;
  const rand = Math.random().toString(36).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4).padEnd(4, 'X');
  const seq = String(Date.now()).slice(-4);
  return `${prefix}-${yymm}-${seq}${rand}`;
}

export function normalizeCustomFields(raw) {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((f) => ({
      label: String(f?.label || '').trim(),
      value: String(f?.value ?? '').trim(),
    }))
    .filter((f) => f.label && f.value !== '');
}

export function escapeCsvCell(value) {
  if (value === null || value === undefined) return '""';
  const str = String(value).replace(/\r?\n/g, ' ');
  return `"${str.replace(/"/g, '""')}"`;
}

export function safeFilename(value, fallback = 'report') {
  const cleaned = String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || fallback;
}

export function normalizePhoneForWhatsApp(phone) {
  if (!phone) return '';
  let digits = String(phone).replace(/[^\d+]/g, '');
  if (digits.startsWith('+')) digits = digits.slice(1);
  if (digits.startsWith('03') && digits.length === 11) {
    digits = `92${digits.slice(1)}`;
  } else if (digits.startsWith('0') && digits.length >= 10) {
    digits = `92${digits.slice(1)}`;
  }
  return /^\d{10,15}$/.test(digits) ? digits : '';
}

export function debounce(fn, delay = 220) {
  let timer = null;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), delay);
  };
}
