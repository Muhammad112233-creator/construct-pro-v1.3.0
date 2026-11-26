/* ==========================================================================
   CONSTRUCT PRO — Service Worker (Offline App Shell & GitHub Pages Safe)
   ========================================================================== */

const CACHE_VERSION = 'construct-pro-v1.3.0';

const RELATIVE_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './css/tokens.css',
  './css/base.css',
  './css/layout.css',
  './css/components.css',
  './css/pages.css',
  './css/rtl.css',
  './css/print.css',
  './assets/logo/logo-mark.svg',
  './assets/logo/logo-mark-dark.svg',
  './assets/logo/logo-light.svg',
  './assets/logo/logo-dark.svg',
  './assets/logo/logo-mark.png',
  './assets/logo/logo-mark-sm.png',
  './assets/logo/logo-light.png',
  './assets/logo/logo-dark.png',
  './assets/vendor/jspdf.umd.min.js',
  './assets/vendor/jspdf.plugin.autotable.min.js',
  './assets/vendor/exceljs.min.js',
  './assets/vendor/jszip.min.js',
  './icons/favicon.svg',
  './icons/apple-touch-icon.png',
  './icons/icon-72.png',
  './icons/icon-96.png',
  './icons/icon-128.png',
  './icons/icon-144.png',
  './icons/icon-152.png',
  './icons/icon-192.png',
  './icons/icon-384.png',
  './icons/icon-512.png',
  './icons/icon-maskable-192.png',
  './icons/icon-maskable-512.png',
  './js/app.js',
  './js/state.js',
  './js/router.js',
  './database/schema.js',
  './database/db.js',
  './database/repositories.js',
  './components/icons.js',
  './components/splash.js',
  './components/navbar.js',
  './components/modal.js',
  './components/toast.js',
  './components/charts.js',
  './components/project-card.js',
  './components/file-preview.js',
  './pages/dashboard.js',
  './pages/projects.js',
  './pages/project-detail.js',
  './pages/materials.js',
  './pages/labour.js',
  './pages/suppliers.js',
  './pages/expenses.js',
  './pages/fees.js',
  './pages/reminders.js',
  './pages/search.js',
  './pages/analytics.js',
  './pages/gallery.js',
  './pages/reports.js',
  './pages/backup.js',
  './pages/audit.js',
  './pages/trash.js',
  './pages/settings.js',
  './pages/admin.js',
  './reports/report-data.js',
  './reports/pdf-report.js',
  './reports/excel-report.js',
  './reports/word-report.js',
  './reports/csv-report.js',
  './reports/txt-report.js',
  './reports/image-report.js',
  './reports/templates-report.js',
  './reports/print-view.js',
  './utils/i18n.js',
  './utils/formatters.js',
  './utils/validators.js',
  './utils/finance.js',
  './utils/config-helper.js',
  './utils/image-optimizer.js',
  './utils/storage-manager.js',
  './utils/backup-service.js',
  './utils/import-service.js',
  './utils/share.js',
  './utils/pwa.js',
  './utils/demo-seed.js',
];

function resolveScopedUrls() {
  const base = self.registration?.scope || self.location.href;
  return RELATIVE_ASSETS.map((rel) => new URL(rel, base).href);
}

function isLocalDevHost() {
  const host = self.location.hostname;
  return host === 'localhost' || host === '127.0.0.1' || host === '[::1]';
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_VERSION).then(async (cache) => {
      const urls = resolveScopedUrls();
      const batchSize = 6;
      for (let i = 0; i < urls.length; i += batchSize) {
        const chunk = urls.slice(i, i + batchSize);
        await Promise.allSettled(
          chunk.map((url) =>
            fetch(url, { cache: 'reload' }).then((resp) => {
              if (resp && resp.ok) return cache.put(url, resp);
            })
          )
        );
      }
    })
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => k.startsWith('construct-pro-') && k !== CACHE_VERSION)
          .map((k) => caches.delete(k))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // On local dev servers (VS Code Live Server / localhost), use Network-First
  // so edits & restarts are never masked by stale cached files, with full offline fallback.
  if (req.mode === 'navigate' || isLocalDevHost()) {
    event.respondWith(
      fetch(req)
        .then((resp) => {
          if (resp && resp.ok) {
            const copy = resp.clone();
            caches.open(CACHE_VERSION).then((c) => c.put(req, copy));
          }
          return resp;
        })
        .catch(async () => {
          const directMatch = await caches.match(req);
          if (directMatch) return directMatch;
          if (req.mode === 'navigate') {
            const base = self.registration?.scope || self.location.href;
            return (
              (await caches.match(new URL('./index.html', base).href)) ||
              (await caches.match(new URL('./', base).href))
            );
          }
          throw new Error('Offline and not cached');
        })
    );
    return;
  }

  // Production offline-first cache for static assets on GitHub Pages
  event.respondWith(
    caches.match(req).then((cached) => {
      if (cached) return cached;
      return fetch(req).then((resp) => {
        if (resp && resp.ok) {
          const copy = resp.clone();
          caches.open(CACHE_VERSION).then((c) => c.put(req, copy));
        }
        return resp;
      });
    })
  );
});
