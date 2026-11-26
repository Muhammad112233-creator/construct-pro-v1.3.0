/* ==========================================================================
   CONSTRUCT PRO — Collapsible Sidebar, Topbar & Mobile Bottom Navigation
   ========================================================================== */

import { icon } from './icons.js';
import { escapeHtml } from '../utils/formatters.js';
import { applyPwaUpdate, promptPwaInstall, isAppInstalled } from '../utils/pwa.js';
import { computeBudgetAlerts, computeReminderAlerts } from '../utils/finance.js';

export function renderAppShell(shellEl, ctx) {
  const {
    state,
    t,
    theme,
    lang,
    route,
    sidebarCollapsed,
    mobileMenuOpen,
    pwaInstallReady,
    pwaInstalled,
    pwaUpdateReady,
    isOnline,
    storageStatus,
    backupOverdue,
    navigate,
    toggleSidebar,
    setMobileMenu,
    setTheme,
    setLanguage,
  } = ctx;

  const projectCount = state.projects.filter((p) => p.status !== 'archived').length;
  const trashCount = (state.trash || []).length;
  const remAlerts = computeReminderAlerts(state);
  const budgetAlerts = computeBudgetAlerts(state, state.settings?.budgetAlertThresholdPct || 85);
  const installedNow = pwaInstalled || isAppInstalled();

  const navGroups = [
    {
      label: t('navMain'),
      items: [
        { id: 'dashboard', label: t('dashboard'), iconName: 'dashboard' },
        { id: 'projects', label: t('projects'), iconName: 'projects', badge: projectCount || '' },
        { id: 'search', label: t('globalSearch'), iconName: 'search' },
        { id: 'reminders', label: t('reminders'), iconName: 'bell', badge: remAlerts.activeAlertCount || '' },
      ],
    },
    {
      label: t('navOperations'),
      items: [
        { id: 'materials', label: t('materials'), iconName: 'materials' },
        { id: 'labour', label: t('labour'), iconName: 'labour' },
        { id: 'suppliers', label: t('suppliers'), iconName: 'truck' },
        { id: 'expenses', label: t('expenses'), iconName: 'expenses' },
        { id: 'fees', label: t('fees'), iconName: 'fees' },
      ],
    },
    {
      label: t('navInsights'),
      items: [
        { id: 'analytics', label: t('analytics'), iconName: 'analytics', badge: budgetAlerts.length || '' },
        { id: 'gallery', label: t('gallery'), iconName: 'gallery' },
        { id: 'reports', label: t('reports'), iconName: 'reports' },
      ],
    },
    {
      label: t('navSystem'),
      items: [
        { id: 'backup', label: t('backup'), iconName: 'backup' },
        { id: 'audit', label: t('auditTrail'), iconName: 'history' },
        { id: 'trash', label: t('recentlyDeleted'), iconName: 'trash', badge: trashCount || '' },
        { id: 'settings', label: t('settingsConfig'), iconName: 'sliders' },
        { id: 'admin', label: t('admin'), iconName: 'admin' },
      ],
    },
  ];

  const activeNavId = route === 'project-detail' ? 'projects' : route;
  const pageTitleMap = {
    dashboard: t('dashboard'),
    projects: t('projectManagement'),
    'project-detail': t('projectHistory'),
    materials: t('materialManagement'),
    labour: t('labourManagement'),
    suppliers: t('suppliers'),
    expenses: t('dailyExpenses'),
    fees: t('feesTitle'),
    reminders: t('reminders'),
    search: t('globalSearch'),
    analytics: t('financialAnalytics'),
    gallery: t('receiptsPhotos'),
    reports: t('reportsTitle'),
    backup: t('backupTitle'),
    audit: t('auditTrail'),
    trash: t('recentlyDeleted'),
    settings: t('settingsConfig'),
    admin: t('adminTitle'),
  };

  const banners = [];
  if (pwaUpdateReady) {
    banners.push(`
      <div class="system-banner info">
        <div class="system-banner-content">${icon('restore', 17)} <span>${escapeHtml(t('updateAvailable'))}</span></div>
        <button type="button" class="btn btn-primary btn-sm" id="banner-reload-sw">${escapeHtml(t('reloadNow'))}</button>
      </div>
    `);
  }
  if (budgetAlerts.length > 0 && (route === 'dashboard' || route === 'projects' || route === 'analytics')) {
    const top = budgetAlerts[0];
    const isCritical = top.level === 'critical';
    banners.push(`
      <div class="system-banner ${isCritical ? 'warning' : 'info'}">
        <div class="system-banner-content">
          ${icon('alert', 17)}
          <span><strong>${escapeHtml(t('budgetAlerts'))}:</strong> ${budgetAlerts.length} project(s) at/over ${isCritical ? '100%' : `${state.settings?.budgetAlertThresholdPct || 85}%`} budget (${escapeHtml(top.project.houseNumber)} — ${top.utilizationPct}%)</span>
        </div>
        <button type="button" class="btn btn-secondary btn-sm" data-nav="analytics">${escapeHtml(t('analytics'))}</button>
      </div>
    `);
  }
  if (storageStatus?.isNearBrowserQuota) {
    banners.push(`
      <div class="system-banner warning">
        <div class="system-banner-content">${icon('alert', 17)} <strong>${escapeHtml(t('storageWarningText'))}</strong></div>
        <button type="button" class="btn btn-secondary btn-sm" data-nav="backup">${escapeHtml(t('manageBackups'))}</button>
      </div>
    `);
  } else if (backupOverdue && state.projects.length > 0) {
    banners.push(`
      <div class="system-banner info">
        <div class="system-banner-content">${icon('backup', 17)} <span>${escapeHtml(t('backupReminderText'))}</span></div>
        <button type="button" class="btn btn-secondary btn-sm" data-nav="backup">${escapeHtml(t('manageBackups'))}</button>
      </div>
    `);
  }

  shellEl.className = `app-shell${sidebarCollapsed ? ' sidebar-collapsed' : ''}${mobileMenuOpen ? ' mobile-menu-open' : ''}`;
  document.body.classList.toggle('mobile-drawer-open', Boolean(mobileMenuOpen));

  shellEl.innerHTML = `
    <div class="mobile-drawer-backdrop ${mobileMenuOpen ? 'open' : ''}" id="mobile-backdrop"></div>

    <!-- Collapsible Sidebar -->
    <aside class="sidebar" aria-label="Main Navigation">
      <div class="sidebar-brand">
        <div class="brand-lockup" data-nav="dashboard">
          <div class="brand-icon-box">
            <img src="./assets/logo/logo-mark.png" alt="CONSTRUCT PRO" />
          </div>
          <div class="brand-text-group">
            <div class="brand-name">CONSTRUCT <span>PRO</span></div>
            <div class="brand-tagline">${escapeHtml(t('tagline'))}</div>
          </div>
        </div>
        <button type="button" class="sidebar-collapse-btn" id="sidebar-collapse-btn" title="${escapeHtml(t('collapseSidebar'))}">
          ${icon('chevronLeft', 16)}
        </button>
        <button type="button" class="mobile-drawer-close-btn" id="mobile-drawer-close-btn" aria-label="${escapeHtml(t('close'))}">
          ${icon('x', 18)}
        </button>
      </div>

      <nav class="sidebar-nav">
        ${navGroups.map((grp) => `
          <div class="nav-section">
            <div class="nav-section-label">${escapeHtml(grp.label)}</div>
            ${grp.items.map((item) => `
              <button
                type="button"
                class="nav-item ${activeNavId === item.id ? 'active' : ''}"
                data-nav="${item.id}"
                title="${escapeHtml(item.label)}"
              >
                <span class="nav-icon">${icon(item.iconName, 19)}</span>
                <span class="nav-label">${escapeHtml(item.label)}</span>
                ${item.badge !== undefined && item.badge !== '' ? `<span class="nav-badge">${item.badge}</span>` : ''}
              </button>
            `).join('')}
          </div>
        `).join('')}
      </nav>

      <div class="sidebar-footer">
        <div class="sidebar-footer-card">
          <div class="sidebar-footer-row">
            <span style="display:inline-flex;align-items:center;gap:7px;">
              <span class="local-status-dot ${isOnline ? '' : 'offline'}"></span>
              <span>${escapeHtml(isOnline ? t('onlineMode') : t('offlineMode'))}</span>
            </span>
          </div>
          <div style="font-size:0.7rem;color:#94A3B8;">${escapeHtml(t('localDatabaseActive'))}</div>
        </div>
      </div>
    </aside>

    <!-- Main Workspace -->
    <div class="main-wrapper">
      <header class="topbar">
        <div class="topbar-start">
          <button type="button" class="topbar-expand-btn" id="topbar-menu-btn" aria-label="${escapeHtml(t('expandSidebar'))}">
            ${icon('menu', 19)}
          </button>
          <div class="mobile-brand-mini" data-nav="dashboard">
            <img src="./assets/logo/logo-mark.png" alt="CONSTRUCT PRO" />
          </div>
          <div class="topbar-title-group">
            <div class="topbar-title">${escapeHtml(pageTitleMap[route] || t('appName'))}</div>
            <div class="topbar-subtitle">${escapeHtml(t('appName'))} · ${escapeHtml(t('tagline'))}</div>
          </div>
        </div>

        <div class="topbar-actions">
          <button type="button" class="btn btn-secondary btn-icon" data-nav="search" title="${escapeHtml(t('globalSearch'))}">
            ${icon('search', 16)}
          </button>

          <span class="status-chip hide-mobile ${isOnline ? '' : 'is-offline'}">
            <span class="local-status-dot ${isOnline ? '' : 'offline'}"></span>
            <span>${escapeHtml(isOnline ? t('onlineMode') : t('offlineMode'))}</span>
          </span>

          ${
            pwaInstallReady && !installedNow
              ? `<button type="button" class="btn btn-teal btn-sm" id="topbar-install-btn">${icon('download', 15)} <span class="hide-mobile">${escapeHtml(t('installApp'))}</span></button>`
              : ''
          }

          <button type="button" class="btn btn-secondary btn-sm" id="topbar-lang-btn" title="Switch Language">
            ${icon('globe', 15)} <span>${escapeHtml(t('switchLang'))}</span>
          </button>

          <button type="button" class="btn btn-secondary btn-icon" id="topbar-theme-btn" title="${escapeHtml(theme === 'dark' ? t('lightMode') : t('darkMode'))}">
            ${icon(theme === 'dark' ? 'sun' : 'moon', 17)}
          </button>
        </div>
      </header>

      <div class="global-banners">${banners.join('')}</div>

      <main class="page-content" id="page-content"></main>
    </div>

    <!-- Mobile Bottom Navigation -->
    <nav class="mobile-bottom-nav" aria-label="Mobile Navigation">
      <div class="mobile-bottom-nav-inner">
        <button type="button" class="bottom-nav-item ${activeNavId === 'dashboard' ? 'active' : ''}" data-nav="dashboard">
          ${icon('dashboard', 20)}
          <span>${escapeHtml(t('dashboard'))}</span>
        </button>
        <button type="button" class="bottom-nav-item ${activeNavId === 'projects' ? 'active' : ''}" data-nav="projects">
          ${icon('projects', 20)}
          <span>${escapeHtml(t('projects'))}</span>
        </button>
        <button type="button" class="bottom-nav-item ${activeNavId === 'materials' ? 'active' : ''}" data-nav="materials">
          ${icon('materials', 20)}
          <span>${escapeHtml(t('materials'))}</span>
        </button>
        <button type="button" class="bottom-nav-item ${activeNavId === 'reports' ? 'active' : ''}" data-nav="reports">
          ${icon('reports', 20)}
          <span>${escapeHtml(t('reports'))}</span>
        </button>
        <button type="button" class="bottom-nav-item" id="bottom-more-btn">
          ${icon('menu', 20)}
          <span>${escapeHtml(t('more'))}</span>
        </button>
      </div>
    </nav>
  `;

  shellEl.querySelectorAll('[data-nav]').forEach((el) => {
    el.addEventListener('click', () => {
      setMobileMenu(false);
      navigate(el.dataset.nav);
    });
  });

  shellEl.querySelector('#sidebar-collapse-btn')?.addEventListener('click', () => toggleSidebar(true));
  shellEl.querySelector('#mobile-drawer-close-btn')?.addEventListener('click', () => setMobileMenu(false));
  shellEl.querySelector('#topbar-menu-btn')?.addEventListener('click', () => {
    if (window.innerWidth < 1024) setMobileMenu(!shellEl.classList.contains('mobile-menu-open'));
    else toggleSidebar(false);
  });
  shellEl.querySelector('#bottom-more-btn')?.addEventListener('click', () => {
    setMobileMenu(!shellEl.classList.contains('mobile-menu-open'));
  });
  shellEl.querySelector('#mobile-backdrop')?.addEventListener('click', () => setMobileMenu(false));
  shellEl.querySelector('#topbar-theme-btn')?.addEventListener('click', () => setTheme(theme === 'dark' ? 'light' : 'dark'));
  shellEl.querySelector('#topbar-lang-btn')?.addEventListener('click', () => setLanguage(lang === 'en' ? 'ur' : 'en'));
  shellEl.querySelector('#topbar-install-btn')?.addEventListener('click', async () => {
    const res = await promptPwaInstall();
    if (res.outcome === 'accepted') {
      navigate(route, {}, true);
    }
  });
  shellEl.querySelector('#banner-reload-sw')?.addEventListener('click', () => applyPwaUpdate());
}
