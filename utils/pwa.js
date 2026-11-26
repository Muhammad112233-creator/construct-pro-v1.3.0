/* ==========================================================================
   CONSTRUCT PRO — PWA Registration, Install Prompt & Diagnostics
   Supports root domains AND GitHub Pages repository subpaths cleanly.
   ========================================================================== */

let deferredInstallPrompt = null;
let waitingWorker = null;
let swRegistrationStarted = false;
let appInstalledSession = false;

export function isRunningStandalone() {
  if (typeof window === 'undefined') return false;
  return Boolean(
    window.matchMedia?.('(display-mode: standalone)')?.matches ||
    window.matchMedia?.('(display-mode: window-controls-overlay)')?.matches ||
    window.navigator?.standalone === true
  );
}

export function isAppInstalled() {
  return appInstalledSession || isRunningStandalone();
}

export function initPWA({ onInstallAvailable, onAppInstalled, onUpdateAvailable, onConnectivityChange } = {}) {
  if (typeof window === 'undefined') return;

  const notifyInstallState = () => {
    onInstallAvailable?.(Boolean(deferredInstallPrompt) && !isAppInstalled());
  };

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    notifyInstallState();
  });

  window.addEventListener('appinstalled', () => {
    appInstalledSession = true;
    deferredInstallPrompt = null;
    notifyInstallState();
    onAppInstalled?.();
  });

  const dmMedia = window.matchMedia?.('(display-mode: standalone)');
  if (dmMedia?.addEventListener) {
    dmMedia.addEventListener('change', () => notifyInstallState());
  }

  window.addEventListener('online', () => onConnectivityChange?.(true));
  window.addEventListener('offline', () => onConnectivityChange?.(false));

  // Delay Service Worker registration until the app UI has rendered cleanly
  // so precache fetches never compete with initial module loading on local servers.
  const startSw = () => {
    if (swRegistrationStarted || !('serviceWorker' in navigator)) return;
    swRegistrationStarted = true;

    const hadController = Boolean(navigator.serviceWorker.controller);

    navigator.serviceWorker
      .register('./service-worker.js', { scope: './' })
      .then((reg) => {
        if (reg.waiting) {
          waitingWorker = reg.waiting;
          onUpdateAvailable?.(true);
        }

        reg.addEventListener('updatefound', () => {
          const newWorker = reg.installing;
          if (!newWorker) return;
          newWorker.addEventListener('statechange', () => {
            if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
              waitingWorker = newWorker;
              onUpdateAvailable?.(true);
            }
          });
        });
      })
      .catch((err) => {
        console.warn('[CONSTRUCT PRO] Service Worker registration skipped or failed:', err?.message || err);
      });

    let refreshing = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadController || refreshing) return;
      refreshing = true;
      window.location.reload();
    });
  };

  if (document.readyState === 'complete') {
    setTimeout(startSw, 400);
  } else {
    window.addEventListener('load', () => setTimeout(startSw, 400), { once: true });
  }
}

export function canPromptInstall() {
  return Boolean(deferredInstallPrompt) && !isAppInstalled();
}

export async function promptPwaInstall() {
  if (isAppInstalled()) {
    return { outcome: 'already_installed' };
  }
  if (!deferredInstallPrompt) {
    return { outcome: 'unavailable' };
  }
  const promptEvent = deferredInstallPrompt;
  deferredInstallPrompt = null;
  promptEvent.prompt();
  const choice = await promptEvent.userChoice;
  if (choice?.outcome === 'accepted') {
    appInstalledSession = true;
  }
  return choice || { outcome: 'unknown' };
}

export function applyPwaUpdate() {
  if (waitingWorker) {
    waitingWorker.postMessage({ type: 'SKIP_WAITING' });
  } else {
    window.location.reload();
  }
}

export async function getPwaDiagnostics() {
  const standalone = isAppInstalled();
  const secureContext = typeof window !== 'undefined' ? Boolean(window.isSecureContext) : false;
  const swSupported = typeof navigator !== 'undefined' && 'serviceWorker' in navigator;

  let swRegistered = false;
  let swControlled = false;
  let swScope = '';
  let swState = 'not registered';
  if (swSupported) {
    try {
      const reg = await navigator.serviceWorker.getRegistration('./');
      const worker = reg?.active || reg?.waiting || reg?.installing;
      swRegistered = Boolean(worker);
      swControlled = Boolean(navigator.serviceWorker.controller);
      swScope = reg?.scope || '';
      swState = worker?.state || (swRegistered ? 'active' : 'not registered');
    } catch { /* ignore */ }
  }

  let manifestOk = false;
  let manifest = null;
  let hasRequiredIcons = false;
  if (typeof fetch !== 'undefined') {
    try {
      const mRes = await fetch('./manifest.json', { cache: 'no-store' });
      if (mRes.ok) {
        manifest = await mRes.json();
        const icons = Array.isArray(manifest?.icons) ? manifest.icons : [];
        const has192 = icons.some((i) => String(i.sizes || '').includes('192x192'));
        const has512 = icons.some((i) => String(i.sizes || '').includes('512x512'));
        hasRequiredIcons = has192 && has512;
        manifestOk = Boolean(manifest?.name && manifest?.display === 'standalone' && hasRequiredIcons);
      }
    } catch { /* ignore */ }
  }

  let cacheEntries = 0;
  let cacheName = '';
  if (typeof caches !== 'undefined') {
    try {
      const keys = await caches.keys();
      const cpKey = keys.find((k) => k.startsWith('construct-pro-'));
      if (cpKey) {
        cacheName = cpKey;
        const c = await caches.open(cpKey);
        const list = await c.keys();
        cacheEntries = list.length;
      }
    } catch { /* ignore */ }
  }

  const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
  const isIOS = /iPad|iPhone|iPod/i.test(ua);
  const isAndroid = /Android/i.test(ua);

  return {
    standalone,
    canInstallPrompt: canPromptInstall(),
    canPromptInstall: canPromptInstall(),
    secureContext,
    isSecureContext: secureContext,
    origin: typeof window !== 'undefined' ? window.location.origin : '',
    manifestOk,
    manifestValid: manifestOk,
    manifest,
    hasRequiredIcons,
    swSupported,
    swRegistered,
    swControlled,
    swScope,
    swState,
    cacheName,
    cacheEntries,
    isIOS,
    isAndroid,
  };
}
