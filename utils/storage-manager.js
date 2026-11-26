/* ==========================================================================
   CONSTRUCT PRO — Local Storage Manager & Browser Quota Diagnostics
   ========================================================================== */

import { STORES } from '../database/schema.js';
import { runTx, reqToPromise } from '../database/db.js';

function estimateRecordBytes(obj) {
  try {
    return new Blob([JSON.stringify(obj)]).size;
  } catch {
    return JSON.stringify(obj || {}).length * 2;
  }
}

export async function analyzeStorage(state) {
  const projects = state.projects || [];
  const materials = state.materials || [];
  const labour = state.labour || [];
  const payments = state.payments || [];
  const expenses = state.expenses || [];
  const fees = state.fees || [];
  const feePayments = state.fee_payments || [];
  const attachments = state.attachments || [];
  const backups = state.backups || [];
  const settings = state.settings || {};

  const storeSizes = {
    projects: estimateRecordBytes(projects),
    materials: estimateRecordBytes(materials),
    labour: estimateRecordBytes(labour),
    payments: estimateRecordBytes(payments),
    expenses: estimateRecordBytes(expenses),
    fees: estimateRecordBytes(fees),
    fee_payments: estimateRecordBytes(feePayments),
    attachments: estimateRecordBytes(attachments),
    backups: estimateRecordBytes(backups),
    settings: estimateRecordBytes(settings),
  };

  const appDbBytes = Object.values(storeSizes).reduce((a, b) => a + b, 0);
  const attachmentBytes = storeSizes.attachments;
  const databaseRecordsBytes = appDbBytes - attachmentBytes;

  // Approximate storage per project
  const perProjectMap = new Map();
  for (const p of projects) {
    perProjectMap.set(p.id, {
      project: p,
      recordCount: 1,
      attachmentCount: 0,
      bytes: estimateRecordBytes(p),
      attachmentBytes: 0,
    });
  }

  const assignRow = (row, isAttachment = false) => {
    if (!row.projectId || !perProjectMap.has(row.projectId)) return;
    const entry = perProjectMap.get(row.projectId);
    const sz = estimateRecordBytes(row);
    entry.bytes += sz;
    if (isAttachment) {
      entry.attachmentCount += 1;
      entry.attachmentBytes += sz;
    } else {
      entry.recordCount += 1;
    }
  };

  materials.forEach((r) => assignRow(r, false));
  labour.forEach((r) => assignRow(r, false));
  payments.forEach((r) => assignRow(r, false));
  expenses.forEach((r) => assignRow(r, false));
  fees.forEach((r) => assignRow(r, false));
  feePayments.forEach((r) => assignRow(r, false));
  attachments.forEach((r) => assignRow(r, true));

  const perProjectBreakdown = Array.from(perProjectMap.values()).sort((a, b) => b.bytes - a.bytes);

  // Browser Storage Estimate API
  let browserEstimate = {
    supported: false,
    usage: null,
    quota: null,
    usagePct: null,
    persisted: null,
  };

  if (typeof navigator !== 'undefined' && navigator.storage) {
    try {
      if (typeof navigator.storage.estimate === 'function') {
        const est = await navigator.storage.estimate();
        const usage = typeof est.usage === 'number' ? est.usage : null;
        const quota = typeof est.quota === 'number' && est.quota > 0 ? est.quota : null;
        const usagePct = usage !== null && quota ? Math.round((usage / quota) * 1000) / 10 : null;
        browserEstimate = { ...browserEstimate, supported: true, usage, quota, usagePct };
      }
      if (typeof navigator.storage.persisted === 'function') {
        browserEstimate.persisted = await navigator.storage.persisted();
      }
    } catch {
      // gracefully degrade if browser restricts storage API
    }
  }

  const threshold = Number(settings.storageWarningThreshold || 80);
  const perProjectTargetBytes = Number(settings.perProjectTargetMB || 25) * 1024 * 1024;

  // Trigger warning if browser reported quota % meets threshold OR any advisory threshold check matches
  const isNearBrowserQuota = browserEstimate.usagePct !== null && browserEstimate.usagePct >= threshold;
  const projectsExceedingTarget = perProjectBreakdown.filter((item) => item.bytes >= perProjectTargetBytes);

  return {
    storeSizes,
    appDbBytes,
    databaseRecordsBytes,
    attachmentBytes,
    perProjectBreakdown,
    browserEstimate,
    threshold,
    isNearBrowserQuota,
    projectsExceedingTarget,
  };
}

export async function requestPersistentStorage() {
  if (typeof navigator !== 'undefined' && navigator.storage && typeof navigator.storage.persist === 'function') {
    try {
      const granted = await navigator.storage.persist();
      return { supported: true, granted };
    } catch {
      return { supported: false, granted: false };
    }
  }
  return { supported: false, granted: false };
}

export function findOrphanAttachments(state) {
  const projectIds = new Set((state.projects || []).map((p) => p.id));
  const linkedIds = new Set();
  for (const p of state.projects || []) if (p.coverAttachmentId) linkedIds.add(p.coverAttachmentId);
  for (const m of state.materials || []) if (m.attachmentId) linkedIds.add(m.attachmentId);
  for (const p of state.payments || []) if (p.attachmentId) linkedIds.add(p.attachmentId);
  for (const e of state.expenses || []) if (e.attachmentId) linkedIds.add(e.attachmentId);
  for (const f of state.fees || []) {
    if (f.attachmentId) linkedIds.add(f.attachmentId);
    for (const id of f.attachmentIds || []) linkedIds.add(id);
  }

  return (state.attachments || []).filter((att) => {
    if (att.projectId && !projectIds.has(att.projectId)) return true;
    if ((att.type === 'receipt' || att.type === 'fee_document') && !linkedIds.has(att.id)) return true;
    return false;
  });
}

export async function deleteOrphanAttachments(orphanIds) {
  if (!orphanIds.length) return 0;
  return runTx(STORES.ATTACHMENTS, 'readwrite', async (stores) => {
    for (const id of orphanIds) {
      await reqToPromise(stores[STORES.ATTACHMENTS].delete(id));
    }
    return orphanIds.length;
  });
}
