/* ==========================================================================
   CONSTRUCT PRO — Report Download & WhatsApp Sharing Helper
   Honest Web Share API file sharing + clear wa.me fallback instructions.
   ========================================================================== */

import { normalizePhoneForWhatsApp } from './formatters.js';

export function downloadBlobFile(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(url);
    a.remove();
  }, 1500);
}

export function canBrowserShareFile(file) {
  try {
    return (
      typeof navigator !== 'undefined' &&
      typeof navigator.share === 'function' &&
      typeof navigator.canShare === 'function' &&
      navigator.canShare({ files: [file] })
    );
  } catch {
    return false;
  }
}

export async function shareReportFile({ blob, filename, mimeType, title, summaryText, clientPhone = '' }) {
  const file = new File([blob], filename, { type: mimeType || blob.type });

  if (canBrowserShareFile(file)) {
    try {
      await navigator.share({
        title: title || 'CONSTRUCT PRO Report',
        text: summaryText || '',
        files: [file],
      });
      return { method: 'web_share', shared: true };
    } catch (err) {
      if (err && err.name === 'AbortError') {
        return { method: 'web_share', shared: false, cancelled: true };
      }
      // Fall through to download + manual WhatsApp fallback if OS share fails
    }
  }

  // Fallback: Download file first & return wa.me link for manual attachment
  downloadBlobFile(blob, filename);
  const waNumber = normalizePhoneForWhatsApp(clientPhone);
  const encodedText = encodeURIComponent(summaryText || title || 'CONSTRUCT PRO Project Report');
  const waUrl = waNumber
    ? `https://wa.me/${waNumber}?text=${encodedText}`
    : `https://wa.me/?text=${encodedText}`;

  return {
    method: 'manual_fallback',
    shared: false,
    downloaded: true,
    filename,
    waUrl,
  };
}
