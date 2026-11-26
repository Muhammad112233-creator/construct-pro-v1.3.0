/* ==========================================================================
   CONSTRUCT PRO — Local JSON Backup & Safe Restore Engine (v3 Stores Ready)
   ========================================================================== */

import { DB_VERSION, STORES, DEFAULT_SETTINGS } from '../database/schema.js';
import { runTx, reqToPromise, getAllRecords } from '../database/db.js';
import { BackupsRepo, SettingsRepo, AuditLogRepo } from '../database/repositories.js';
import { validateBackupPayload } from './validators.js';
import { todayISO } from './formatters.js';

export const BACKUP_FORMAT_VERSION = '1.3.0';

function safeDownloadBlob(blob, filename) {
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

function normalizeHouse(val) {
  return String(val || '').trim().toLowerCase();
}

export async function buildBackupPayload({ projectId = null } = {}) {
  const [
    projects,
    materials,
    labour,
    payments,
    expenses,
    fees,
    feePayments,
    attachments,
    trash,
    suppliers,
    supplierBills,
    supplierPayments,
    reminders,
    auditLog,
    settingsRows,
  ] = await Promise.all([
    getAllRecords(STORES.PROJECTS),
    getAllRecords(STORES.MATERIALS),
    getAllRecords(STORES.LABOUR),
    getAllRecords(STORES.PAYMENTS),
    getAllRecords(STORES.EXPENSES),
    getAllRecords(STORES.FEES),
    getAllRecords(STORES.FEE_PAYMENTS),
    getAllRecords(STORES.ATTACHMENTS),
    getAllRecords(STORES.TRASH),
    getAllRecords(STORES.SUPPLIERS),
    getAllRecords(STORES.SUPPLIER_BILLS),
    getAllRecords(STORES.SUPPLIER_PAYMENTS),
    getAllRecords(STORES.REMINDERS),
    getAllRecords(STORES.AUDIT_LOG),
    getAllRecords(STORES.SETTINGS),
  ]);

  let filteredProjects = projects;
  let filteredMaterials = materials;
  let filteredLabour = labour;
  let filteredPayments = payments;
  let filteredExpenses = expenses;
  let filteredFees = fees;
  let filteredFeePayments = feePayments;
  let filteredAttachments = attachments;
  let filteredTrash = trash;
  let filteredSuppliers = suppliers;
  let filteredSupplierBills = supplierBills;
  let filteredSupplierPayments = supplierPayments;
  let filteredReminders = reminders;
  let filteredAuditLog = auditLog;
  let targetProject = null;

  if (projectId) {
    targetProject = projects.find((p) => p.id === projectId) || null;
    filteredProjects = targetProject ? [targetProject] : [];
    filteredMaterials = materials.filter((r) => r.projectId === projectId);
    filteredLabour = labour.filter((r) => r.projectId === projectId);
    filteredPayments = payments.filter((r) => r.projectId === projectId);
    filteredExpenses = expenses.filter((r) => r.projectId === projectId);
    filteredFees = fees.filter((r) => r.projectId === projectId);
    filteredFeePayments = feePayments.filter((r) => r.projectId === projectId);
    filteredAttachments = attachments.filter((r) => r.projectId === projectId);
    filteredTrash = trash.filter((r) => r.projectId === projectId || r.entityId === projectId);
    filteredSupplierBills = supplierBills.filter((r) => r.projectId === projectId);
    filteredSupplierPayments = supplierPayments.filter((r) => r.projectId === projectId);
    const supIds = new Set([
      ...filteredMaterials.map((m) => m.supplierId).filter(Boolean),
      ...filteredSupplierBills.map((b) => b.supplierId).filter(Boolean),
      ...filteredSupplierPayments.map((p) => p.supplierId).filter(Boolean),
    ]);
    filteredSuppliers = suppliers.filter((s) => supIds.has(s.id));
    filteredReminders = reminders.filter((r) => r.projectId === projectId);
    filteredAuditLog = auditLog.filter((a) => a.projectId === projectId);
  }

  const portableSettings = {};
  for (const row of settingsRows) {
    if (row.key !== 'adminPinHash') {
      portableSettings[row.key] = row.value;
    }
  }

  return {
    appName: 'CONSTRUCT PRO',
    backupVersion: BACKUP_FORMAT_VERSION,
    schemaVersion: DB_VERSION,
    backupType: projectId ? 'project' : 'full',
    projectId: projectId || null,
    projectName: targetProject ? `${targetProject.houseNumber} - ${targetProject.name}` : null,
    createdAt: new Date().toISOString(),
    counts: {
      projects: filteredProjects.length,
      materials: filteredMaterials.length,
      labour: filteredLabour.length,
      payments: filteredPayments.length,
      expenses: filteredExpenses.length,
      fees: filteredFees.length,
      fee_payments: filteredFeePayments.length,
      attachments: filteredAttachments.length,
      suppliers: filteredSuppliers.length,
      supplier_bills: filteredSupplierBills.length,
      supplier_payments: filteredSupplierPayments.length,
      reminders: filteredReminders.length,
      trash: filteredTrash.length,
    },
    data: {
      projects: filteredProjects,
      materials: filteredMaterials,
      labour: filteredLabour,
      payments: filteredPayments,
      expenses: filteredExpenses,
      fees: filteredFees,
      fee_payments: filteredFeePayments,
      attachments: filteredAttachments,
      suppliers: filteredSuppliers,
      supplier_bills: filteredSupplierBills,
      supplier_payments: filteredSupplierPayments,
      reminders: filteredReminders,
      audit_log: filteredAuditLog,
      trash: filteredTrash,
      settings: projectId ? {} : portableSettings,
    },
  };
}

export async function exportBackupFile({ projectId = null, download = true } = {}) {
  const payload = await buildBackupPayload({ projectId });
  const jsonStr = JSON.stringify(payload, null, 2);
  const blob = new Blob([jsonStr], { type: 'application/json' });
  const slug = projectId && payload.projectName
    ? payload.projectName.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 32)
    : 'full';
  const fileName = `construct-pro-backup-${slug}-${todayISO()}.json`;

  if (download) safeDownloadBlob(blob, fileName);

  await BackupsRepo.log({
    backupType: projectId ? 'project_export' : 'full_export',
    projectId,
    projectName: payload.projectName,
    fileName,
    sizeBytes: blob.size,
    counts: payload.counts,
  });

  if (!projectId) {
    await SettingsRepo.set('lastBackupAt', payload.createdAt);
  }

  return { payload, blob, fileName, sizeBytes: blob.size };
}

export async function inspectBackupFile(file) {
  if (!file) throw new Error('No backup file selected.');
  const text = await file.text();
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('The selected file is not valid JSON.');
  }

  const check = validateBackupPayload(parsed);
  if (!check.valid) throw new Error(check.errors.join(' '));

  const [
    curProjects,
    curMaterials,
    curLabour,
    curPayments,
    curExpenses,
    curFees,
    curFeePayments,
    curAttachments,
    curSuppliers,
    curSupplierBills,
    curSupplierPayments,
    curReminders,
    curTrash,
  ] = await Promise.all([
    getAllRecords(STORES.PROJECTS),
    getAllRecords(STORES.MATERIALS),
    getAllRecords(STORES.LABOUR),
    getAllRecords(STORES.PAYMENTS),
    getAllRecords(STORES.EXPENSES),
    getAllRecords(STORES.FEES),
    getAllRecords(STORES.FEE_PAYMENTS),
    getAllRecords(STORES.ATTACHMENTS),
    getAllRecords(STORES.SUPPLIERS),
    getAllRecords(STORES.SUPPLIER_BILLS),
    getAllRecords(STORES.SUPPLIER_PAYMENTS),
    getAllRecords(STORES.REMINDERS),
    getAllRecords(STORES.TRASH),
  ]);

  const countDiff = (incoming, current) => {
    const existingIds = new Set(current.map((r) => r.id));
    let duplicates = 0;
    let fresh = 0;
    for (const item of incoming || []) {
      if (item?.id && existingIds.has(item.id)) duplicates += 1;
      else fresh += 1;
    }
    return { total: (incoming || []).length, fresh, duplicates };
  };

  const curProjectIds = new Set(curProjects.map((p) => p.id));
  const curHouses = new Map(curProjects.map((p) => [normalizeHouse(p.houseNumber), p]));
  const conflictingProjects = [];
  for (const incProj of parsed.data.projects || []) {
    if (!incProj) continue;
    const idMatch = incProj.id && curProjectIds.has(incProj.id);
    const houseMatch = curHouses.get(normalizeHouse(incProj.houseNumber));
    if (idMatch || houseMatch) {
      conflictingProjects.push({
        id: incProj.id,
        houseNumber: incProj.houseNumber,
        name: incProj.name,
        matchType: idMatch ? 'same_id' : 'same_house_number',
      });
    }
  }

  const diff = {
    projects: countDiff(parsed.data.projects, curProjects),
    materials: countDiff(parsed.data.materials, curMaterials),
    labour: countDiff(parsed.data.labour, curLabour),
    payments: countDiff(parsed.data.payments, curPayments),
    expenses: countDiff(parsed.data.expenses, curExpenses),
    ...(Array.isArray(parsed.data.fees) ? { fees: countDiff(parsed.data.fees, curFees) } : {}),
    ...(Array.isArray(parsed.data.fee_payments) ? { fee_payments: countDiff(parsed.data.fee_payments, curFeePayments) } : {}),
    attachments: countDiff(parsed.data.attachments, curAttachments),
    ...(Array.isArray(parsed.data.suppliers) ? { suppliers: countDiff(parsed.data.suppliers, curSuppliers) } : {}),
    ...(Array.isArray(parsed.data.supplier_bills) ? { supplier_bills: countDiff(parsed.data.supplier_bills, curSupplierBills) } : {}),
    ...(Array.isArray(parsed.data.supplier_payments) ? { supplier_payments: countDiff(parsed.data.supplier_payments, curSupplierPayments) } : {}),
    ...(Array.isArray(parsed.data.reminders) ? { reminders: countDiff(parsed.data.reminders, curReminders) } : {}),
    ...(Array.isArray(parsed.data.trash) ? { trash: countDiff(parsed.data.trash, curTrash) } : {}),
  };

  const totalIncoming = Object.values(diff).reduce((s, d) => s + d.total, 0);
  const totalDuplicates = Object.values(diff).reduce((s, d) => s + d.duplicates, 0);
  const totalFresh = Object.values(diff).reduce((s, d) => s + d.fresh, 0);

  return {
    fileName: file.name,
    sizeBytes: file.size,
    payload: parsed,
    diff,
    conflictingProjects,
    existingProjectsCount: curProjects.length,
    totalIncoming,
    totalDuplicates,
    totalFresh,
  };
}

export async function applyBackupRestore(inspection, mode = 'merge_skip') {
  const { payload, fileName, sizeBytes } = inspection;
  const storesList = [
    STORES.PROJECTS,
    STORES.MATERIALS,
    STORES.LABOUR,
    STORES.PAYMENTS,
    STORES.EXPENSES,
    STORES.FEES,
    STORES.FEE_PAYMENTS,
    STORES.ATTACHMENTS,
    STORES.SUPPLIERS,
    STORES.SUPPLIER_BILLS,
    STORES.SUPPLIER_PAYMENTS,
    STORES.REMINDERS,
    STORES.AUDIT_LOG,
    STORES.TRASH,
    STORES.SETTINGS,
  ];

  const stats = { inserted: 0, updated: 0, skipped: 0 };

  await runTx(storesList, 'readwrite', async (stores) => {
    const entityStores = [
      STORES.PROJECTS,
      STORES.MATERIALS,
      STORES.LABOUR,
      STORES.PAYMENTS,
      STORES.EXPENSES,
      STORES.FEES,
      STORES.FEE_PAYMENTS,
      STORES.ATTACHMENTS,
      STORES.SUPPLIERS,
      STORES.SUPPLIER_BILLS,
      STORES.SUPPLIER_PAYMENTS,
      STORES.REMINDERS,
      STORES.AUDIT_LOG,
      STORES.TRASH,
    ];

    if (mode === 'replace_all') {
      for (const storeName of entityStores) {
        await reqToPromise(stores[storeName].clear());
      }
    }

    for (const storeName of entityStores) {
      const store = stores[storeName];
      const existingRows = mode === 'replace_all' ? [] : await reqToPromise(store.getAll());
      const existingMap = new Map(existingRows.map((r) => [r.id, r]));
      const existingHouses =
        storeName === STORES.PROJECTS ? new Set(existingRows.map((r) => normalizeHouse(r.houseNumber))) : null;

      for (const item of payload.data[storeName] || []) {
        if (!item || !item.id) continue;
        const exists = existingMap.has(item.id);
        const houseConflict = existingHouses && !exists && existingHouses.has(normalizeHouse(item.houseNumber));

        if (mode === 'merge_skip' && (exists || houseConflict)) {
          stats.skipped += 1;
          continue;
        }
        await reqToPromise(store.put(item));
        if (exists) stats.updated += 1;
        else stats.inserted += 1;
      }
    }

    if (mode === 'replace_all' && payload.data.settings && typeof payload.data.settings === 'object') {
      for (const [k, v] of Object.entries(payload.data.settings)) {
        if (k === 'adminPinHash') continue;
        if (k in DEFAULT_SETTINGS) {
          await reqToPromise(stores[STORES.SETTINGS].put({ key: k, value: v }));
        }
      }
    }
  });

  await BackupsRepo.log({
    backupType: `restore_${mode}`,
    projectId: payload.projectId || null,
    projectName: payload.projectName || null,
    fileName,
    sizeBytes,
    counts: payload.counts || {},
  });

  await AuditLogRepo.log({
    action: 'restore',
    entityType: 'backup',
    title: `${fileName} (${mode}: +${stats.inserted}, ~${stats.updated})`,
  });

  return stats;
}
