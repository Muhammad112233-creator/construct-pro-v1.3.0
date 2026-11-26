/* ==========================================================================
   CONSTRUCT PRO — Lightweight Branded Splash Screen Controller
   ========================================================================== */

import { escapeHtml } from '../utils/formatters.js';

export function updateSplashLocale(t) {
  const tagEl = document.querySelector('#splash-tagline-text');
  const statusEl = document.querySelector('#splash-status-text');
  if (tagEl) tagEl.textContent = t('tagline');
  if (statusEl) statusEl.textContent = t('splashInitializing');
}

export function hideSplash(t) {
  const splash = document.getElementById('app-splash');
  if (!splash) return;
  const statusEl = splash.querySelector('#splash-status-text');
  if (statusEl && t) statusEl.textContent = escapeHtml(t('splashReady'));
  setTimeout(() => {
    splash.classList.add('is-leaving');
    setTimeout(() => splash.remove(), 420);
  }, 180);
}
