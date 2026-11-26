/* ==========================================================================
   CONSTRUCT PRO — Application Bootstrap & Page Orchestrator
   ========================================================================== */

import { appStore } from './state.js';
import { parseHashRoute, pushHashRoute } from './router.js';
import { openDatabase } from '../database/db.js';
import { loadAllDatabaseData, SettingsRepo } from '../database/repositories.js';
import { createTranslator } from '../utils/i18n.js';
import { analyzeStorage } from '../utils/storage-manager.js';
import { initPWA, isAppInstalled } from '../utils/pwa.js';
import { renderAppShell } from '../components/navbar.js';
import { hideSplash, updateSplashLocale } from '../components/splash.js';
import { showToast } from '../components/toast.js';
import { escapeHtml } from '../utils/formatters.js';

import { renderDashboardPage } from '../pages/dashboard.js';
import { renderProjectsPage } from '../pages/projects.js';
import { renderProjectDetailPage } from '../pages/project-detail.js';
import { renderMaterialsPage } from '../pages/materials.js';
import { renderLabourPage } from '../pages/labour.js';
import { renderExpensesPage } from '../pages/expenses.js';
import { renderFeesPage } from '../pages/fees.js';
import { renderSuppliers } from '../pages/suppliers.js';
import { renderReminders } from '../pages/reminders.js';
import { renderGlobalSearch } from '../pages/search.js';
import { renderAnalyticsPage } from '../pages/analytics.js';
import { renderGalleryPage } from '../pages/gallery.js';
import { renderReportsPage } from '../pages/reports.js';
import { renderBackupPage } from '../pages/backup.js';
import { renderTrashPage } from '../pages/trash.js';
import { renderAuditTrail } from '../pages/audit.js';
import { renderSettings } from '../pages/settings.js';
import { renderAdminPage } from '../pages/admin.js';

const t = createTranslator(() => appStore.lang);

function applyThemeAndDirection(theme, lang) {
  appStore.theme = theme === 'dark' ? 'dark' : 'light';
  appStore.lang = lang === 'ur' ? 'ur' : 'en';

  document.documentElement.setAttribute('data-theme', appStore.theme);
  document.documentElement.setAttribute('lang', appStore.lang);
  document.documentElement.setAttribute('dir', appStore.lang === 'ur' ? 'rtl' : 'ltr');

  try {
    localStorage.setItem('cp_theme', appStore.theme);
    localStorage.setItem('cp_lang', appStore.lang);
  } catch { /* ignore private mode */ }
}

function isBackupOverdue(settings) {
  const days = Number(settings.backupReminderDays || 7);
  if (!settings.lastBackupAt) return true;
  const elapsedDays = (Date.now() - new Date(settings.lastBackupAt).getTime()) / (1000 * 60 * 60 * 24);
  return elapsedDays >= days;
}

function analyzeStorageSafely(data) {
  return Promise.race([
    analyzeStorage(data).catch(() => null),
    new Promise((resolve) => setTimeout(() => resolve(null), 3000)),
  ]);
}

function buildContext() {
  return {
    state: appStore.data,
    theme: appStore.theme,
    lang: appStore.lang,
    route: appStore.route,
    sidebarCollapsed: appStore.sidebarCollapsed,
    mobileMenuOpen: appStore.mobileMenuOpen,
    pwaInstallReady: appStore.pwaInstallReady,
    pwaInstalled: appStore.pwaInstalled || isAppInstalled(),
    pwaUpdateReady: appStore.pwaUpdateReady,
    isOnline: appStore.isOnline,
    storageStatus: appStore.storageStatus,
    backupOverdue: isBackupOverdue(appStore.data.settings || {}),
    t,
    navigate,
    refreshData,
    refresh: refreshData,
    toggleSidebar,
    setMobileMenu,
    setTheme,
    setLanguage,
  };
}

function renderActiveRoute() {
  const shellEl = document.getElementById('app-shell');
  if (!shellEl) return;
  const ctx = buildContext();
  renderAppShell(shellEl, ctx);

  const pageEl = document.getElementById('page-content');
  if (!pageEl) return;

  const r = appStore.route;
  const params = appStore.routeParams || {};

  if (r === 'dashboard') renderDashboardPage(pageEl, ctx);
  else if (r === 'projects') renderProjectsPage(pageEl, ctx);
  else if (r === 'project-detail') renderProjectDetailPage(pageEl, ctx, params);
  else if (r === 'materials') renderMaterialsPage(pageEl, ctx);
  else if (r === 'labour') renderLabourPage(pageEl, ctx);
  else if (r === 'suppliers') renderSuppliers(pageEl, ctx);
  else if (r === 'expenses') renderExpensesPage(pageEl, ctx);
  else if (r === 'fees') renderFeesPage(pageEl, ctx, params);
  else if (r === 'reminders') renderReminders(pageEl, ctx);
  else if (r === 'search') renderGlobalSearch(pageEl, ctx);
  else if (r === 'analytics') renderAnalyticsPage(pageEl, ctx);
  else if (r === 'gallery') renderGalleryPage(pageEl, ctx);
  else if (r === 'reports') renderReportsPage(pageEl, ctx, params);
  else if (r === 'backup') renderBackupPage(pageEl, ctx);
  else if (r === 'trash') renderTrashPage(pageEl, ctx);
  else if (r === 'audit') renderAuditTrail(pageEl, ctx);
  else if (r === 'settings') renderSettings(pageEl, ctx);
  else if (r === 'admin') renderAdminPage(pageEl, ctx);
  else renderDashboardPage(pageEl, ctx);
}

function navigate(route, params = {}) {
  appStore.route = route;
  appStore.routeParams = params;
  const changed = pushHashRoute(route, params);
  if (!changed) renderActiveRoute();
  try {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  } catch {
    window.scrollTo(0, 0);
  }
}

async function refreshData() {
  appStore.data = await loadAllDatabaseData();
  appStore.storageStatus = await analyzeStorageSafely(appStore.data);
  renderActiveRoute();
}

async function toggleSidebar(collapsed) {
  appStore.sidebarCollapsed = collapsed;
  await SettingsRepo.set('sidebarCollapsed', collapsed).catch(() => {});
  renderActiveRoute();
}

function setMobileMenu(open) {
  appStore.mobileMenuOpen = Boolean(open);
  const shellEl = document.getElementById('app-shell');
  const backdrop = document.getElementById('mobile-backdrop');
  shellEl?.classList.toggle('mobile-menu-open', appStore.mobileMenuOpen);
  backdrop?.classList.toggle('open', appStore.mobileMenuOpen);
  document.body.classList.toggle('mobile-drawer-open', appStore.mobileMenuOpen);
}

async function setTheme(nextTheme) {
  applyThemeAndDirection(nextTheme, appStore.lang);
  await SettingsRepo.set('theme', appStore.theme).catch(() => {});
  renderActiveRoute();
}

async function setLanguage(nextLang) {
  applyThemeAndDirection(appStore.theme, nextLang);
  await SettingsRepo.set('language', appStore.lang).catch(() => {});
  renderActiveRoute();
}

async function bootstrap() {
  if (typeof window !== 'undefined') {
    window.__CP_MODULE_LOADED__ = true;
  }

  try {
    const cachedTheme = localStorage.getItem('cp_theme') || 'light';
    const cachedLang = localStorage.getItem('cp_lang') || 'en';
    applyThemeAndDirection(cachedTheme, cachedLang);
    updateSplashLocale(t);
  } catch { /* noop */ }

  try {
    await openDatabase();
    appStore.data = await loadAllDatabaseData();
    const s = appStore.data.settings || {};
    applyThemeAndDirection(s.theme || appStore.theme, s.language || appStore.lang);
    appStore.sidebarCollapsed = Boolean(s.sidebarCollapsed);

    const parsed = parseHashRoute();
    appStore.route = parsed.route;
    appStore.routeParams = parsed.params;

    renderActiveRoute();
    if (typeof window !== 'undefined') window.__CP_BOOTED__ = true;
    hideSplash(t);

    // Non-blocking storage estimate & deferred PWA Service Worker registration
    analyzeStorageSafely(appStore.data).then((st) => {
      appStore.storageStatus = st;
      if (st?.isNearBrowserQuota) renderActiveRoute();
    });

    initPWA({
      onInstallAvailable: (ready) => {
        appStore.pwaInstallReady = ready;
        renderActiveRoute();
      },
      onAppInstalled: () => {
        appStore.pwaInstalled = true;
        appStore.pwaInstallReady = false;
        renderActiveRoute();
        showToast({
          type: 'success',
          title: t('appName'),
          message: t('standaloneMode'),
        });
      },
      onUpdateAvailable: (ready) => {
        appStore.pwaUpdateReady = ready;
        renderActiveRoute();
      },
      onConnectivityChange: (online) => {
        appStore.isOnline = online;
        renderActiveRoute();
        showToast({
          type: online ? 'success' : 'warning',
          title: online ? t('onlineMode') : t('offlineMode'),
          message: t('localDatabaseActive'),
          duration: 2400,
        });
      },
    });
  } catch (err) {
    console.error('[CONSTRUCT PRO] Startup failed:', err);
    if (typeof window !== 'undefined') window.__CP_BOOTED__ = true;
    hideSplash(t);
    const shell = document.getElementById('app-shell');
    if (shell) {
      shell.innerHTML = `
        <div style="margin:48px auto;max-width:560px;padding:28px;" class="card">
          <h2 style="color:var(--danger-600);margin-bottom:8px;">Local Database Initialization Error</h2>
          <p class="fs-sm text-secondary" style="margin-bottom:14px;">${escapeHtml(err?.message || 'IndexedDB could not be opened in this browser context.')}</p>
          <div class="system-banner info" style="margin-bottom:16px;font-size:0.82rem;">
            <span><strong>Using VS Code?</strong> If you opened this inside VS Code's built-in preview panel, IndexedDB may be restricted by the editor pane. Right-click <code>index.html</code> → <strong>Open with Live Server</strong> and open the <code>http://127.0.0.1:5500/</code> URL directly in Chrome or Edge.</span>
          </div>
          <button type="button" class="btn btn-primary" onclick="window.location.reload()">Retry Loading</button>
        </div>
      `;
    }
  }

  window.addEventListener('hashchange', () => {
    const parsed = parseHashRoute();
    appStore.route = parsed.route;
    appStore.routeParams = parsed.params;
    renderActiveRoute();
  });

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && appStore.mobileMenuOpen) {
      setMobileMenu(false);
    }
  });

  let resizeTimer = null;
  window.addEventListener('resize', () => {
    if (window.innerWidth >= 1024 && appStore.mobileMenuOpen) {
      setMobileMenu(false);
    }
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      if (appStore.route === 'dashboard' || appStore.route === 'analytics') {
        renderActiveRoute();
      }
    }, 220);
  });
}

bootstrap();
