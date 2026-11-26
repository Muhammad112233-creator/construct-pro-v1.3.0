/* ==========================================================================
   CONSTRUCT PRO — Reactive Central Store
   ========================================================================== */

export const appStore = {
  data: {
    projects: [],
    materials: [],
    labour: [],
    payments: [],
    expenses: [],
    fees: [],
    fee_payments: [],
    attachments: [],
    backups: [],
    settings: {},
    trash: [],
    suppliers: [],
    supplier_bills: [],
    supplier_payments: [],
    audit_log: [],
    reminders: [],
  },
  theme: 'light',
  lang: 'en',
  route: 'dashboard',
  routeParams: {},
  sidebarCollapsed: false,
  mobileMenuOpen: false,
  pwaInstallReady: false,
  pwaInstalled: false,
  pwaUpdateReady: false,
  isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
  storageStatus: null,
};
