/* ==========================================================================
   CONSTRUCT PRO — GitHub-Pages-Safe Hash SPA Router
   ========================================================================== */

const VALID_ROUTES = new Set([
  'dashboard',
  'projects',
  'project-detail',
  'materials',
  'labour',
  'expenses',
  'fees',
  'suppliers',
  'reminders',
  'search',
  'analytics',
  'gallery',
  'reports',
  'backup',
  'trash',
  'audit',
  'settings',
  'admin',
]);

export function parseHashRoute() {
  const raw = (window.location.hash || '#dashboard').replace(/^#/, '');
  const [routePart, queryPart] = raw.split('?');
  const route = VALID_ROUTES.has(routePart) ? routePart : 'dashboard';
  const params = {};
  if (queryPart) {
    const usp = new URLSearchParams(queryPart);
    for (const [k, v] of usp.entries()) {
      params[k] = v;
    }
  }
  return { route, params };
}

export function pushHashRoute(route, params = {}) {
  const safeRoute = VALID_ROUTES.has(route) ? route : 'dashboard';
  const entries = Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== '');
  const qs = entries.length ? `?${new URLSearchParams(entries).toString()}` : '';
  const targetHash = `#${safeRoute}${qs}`;
  if (window.location.hash !== targetHash) {
    window.location.hash = targetHash;
    return true;
  }
  return false;
}
