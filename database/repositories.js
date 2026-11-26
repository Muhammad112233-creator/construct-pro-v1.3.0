/* ==========================================================================
   CONSTRUCT PRO — Domain Repositories, Audit Trail & Transactional Integrity
   ========================================================================== */

import { STORES, DEFAULT_SETTINGS } from './schema.js';
import {
  getAllRecords,
  getRecordById,
  getRecordsByIndex,
  putRecord,
  deleteRecord,
  runTx,
  reqToPromise,
  DatabaseError,
} from './db.js';
import { generateId, generateRefNo, normalizeCustomFields, roundMoney } from '../utils/formatters.js';

function sanitizeForAudit(obj) {
  if (!obj || typeof obj !== 'object') return null;
  const copy = { ...obj };
  if (typeof copy.dataUrl === 'string' && copy.dataUrl.length > 64) {
    copy.dataUrl = `[image:${copy.fileName || 'dataUrl'}]`;
  }
  if (typeof copy.thumbnailUrl === 'string' && copy.thumbnailUrl.length > 64) {
    copy.thumbnailUrl = `[thumb]`;
  }
  return copy;
}

export const AuditLogRepo = {
  async list(limit = 500) {
    const rows = await getAllRecords(STORES.AUDIT_LOG);
    rows.sort((a, b) => (b.timestamp || '').localeCompare(a.timestamp || ''));
    return limit > 0 ? rows.slice(0, limit) : rows;
  },

  async log({ action, entityType, entityId, projectId = null, title = '', previousValues = null, updatedValues = null }) {
    try {
      const entry = {
        id: generateId('aud'),
        action, // 'create' | 'update' | 'delete' | 'restore' | 'archive' | 'import'
        entityType,
        entityId: entityId || null,
        projectId: projectId || null,
        title: String(title || '').trim(),
        previousValues: sanitizeForAudit(previousValues),
        updatedValues: sanitizeForAudit(updatedValues),
        timestamp: new Date().toISOString(),
      };
      await putRecord(STORES.AUDIT_LOG, entry);
      return entry;
    } catch {
      return null;
    }
  },
};

export const SettingsRepo = {
  async getAll() {
    const rows = await getAllRecords(STORES.SETTINGS);
    const merged = { ...DEFAULT_SETTINGS };
    for (const row of rows) {
      merged[row.key] = row.value;
    }
    return merged;
  },

  async get(key, fallback = undefined) {
    const rec = await getRecordById(STORES.SETTINGS, key);
    return rec ? rec.value : (fallback !== undefined ? fallback : DEFAULT_SETTINGS[key]);
  },

  async set(key, value) {
    await putRecord(STORES.SETTINGS, { key, value });
    return value;
  },

  async setMany(entries) {
    return runTx(STORES.SETTINGS, 'readwrite', async (stores) => {
      for (const [key, value] of Object.entries(entries)) {
        await reqToPromise(stores[STORES.SETTINGS].put({ key, value }));
      }
    });
  },
};

export const ProjectsRepo = {
  async list() {
    const list = await getAllRecords(STORES.PROJECTS);
    return list.sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
  },

  async get(id) {
    return getRecordById(STORES.PROJECTS, id);
  },

  async save(input, { skipAudit = false, customAction = null } = {}) {
    const now = new Date().toISOString();
    const existing = input.id ? await this.get(input.id) : null;
    const record = {
      id: existing?.id || input.id || generateId('proj'),
      refNo: existing?.refNo || input.refNo || generateRefNo('PRJ'),
      houseNumber: String(input.houseNumber || '').trim(),
      name: String(input.name || '').trim(),
      clientName: String(input.clientName || '').trim(),
      clientPhone: String(input.clientPhone || '').trim(),
      location: String(input.location || '').trim(),
      phaseBlock: String(input.phaseBlock || '').trim(),
      startDate: input.startDate || '',
      expectedCompletionDate: input.expectedCompletionDate || '',
      actualCompletionDate: input.actualCompletionDate || '',
      estimatedBudget: roundMoney(input.estimatedBudget || 0),
      description: String(input.description || '').trim(),
      status: input.status || 'active',
      notes: String(input.notes || '').trim(),
      coverAttachmentId: input.coverAttachmentId ?? existing?.coverAttachmentId ?? null,
      archivedAt: input.status === 'archived' ? (existing?.archivedAt || now) : null,
      previousStatus: input.previousStatus ?? existing?.previousStatus ?? 'active',
      customFields: normalizeCustomFields(input.customFields !== undefined ? input.customFields : existing?.customFields),
      createdAt: existing?.createdAt || now,
      updatedAt: now,
    };
    await putRecord(STORES.PROJECTS, record);
    if (!skipAudit) {
      await AuditLogRepo.log({
        action: customAction || (existing ? 'update' : 'create'),
        entityType: 'project',
        entityId: record.id,
        projectId: record.id,
        title: `${record.houseNumber} — ${record.name}`,
        previousValues: existing,
        updatedValues: record,
      });
    }
    return record;
  },

  async archive(id) {
    const proj = await this.get(id);
    if (!proj) return null;
    const prev = proj.status !== 'archived' ? proj.status : (proj.previousStatus || 'active');
    return this.save({ ...proj, previousStatus: prev, status: 'archived' }, { customAction: 'archive' });
  },

  async restore(id) {
    const proj = await this.get(id);
    if (!proj) return null;
    const targetStatus = proj.previousStatus && proj.previousStatus !== 'archived' ? proj.previousStatus : 'active';
    return this.save({ ...proj, status: targetStatus, archivedAt: null }, { customAction: 'restore' });
  },

  async deleteCascade(projectId) {
    const childStores = [
      STORES.PROJECTS,
      STORES.MATERIALS,
      STORES.LABOUR,
      STORES.PAYMENTS,
      STORES.EXPENSES,
      STORES.ATTACHMENTS,
    ];
    return runTx(childStores, 'readwrite', async (stores) => {
      await reqToPromise(stores[STORES.PROJECTS].delete(projectId));
      for (const storeName of [STORES.MATERIALS, STORES.LABOUR, STORES.PAYMENTS, STORES.EXPENSES, STORES.ATTACHMENTS]) {
        const idx = stores[storeName].index('projectId');
        const records = await reqToPromise(idx.getAll(projectId));
        for (const rec of records) {
          await reqToPromise(stores[storeName].delete(rec.id));
        }
      }
    });
  },
};

export const MaterialsRepo = {
  async list(projectId = null) {
    const rows = projectId
      ? await getRecordsByIndex(STORES.MATERIALS, 'projectId', projectId)
      : await getAllRecords(STORES.MATERIALS);
    return rows.sort((a, b) => (b.purchaseDate || '').localeCompare(a.purchaseDate || '') || (b.createdAt || '').localeCompare(a.createdAt || ''));
  },

  async get(id) {
    return getRecordById(STORES.MATERIALS, id);
  },

  async save(input, { skipAudit = false } = {}) {
    const now = new Date().toISOString();
    const existing = input.id ? await this.get(input.id) : null;
    const quantity = Number(input.quantity || 0);
    const unitPrice = roundMoney(input.unitPrice || 0);
    const totalPrice = roundMoney(quantity * unitPrice);
    const paymentStatus = input.paymentStatus || 'paid';
    const paidAmount =
      paymentStatus === 'paid'
        ? totalPrice
        : paymentStatus === 'unpaid'
        ? 0
        : Math.min(totalPrice, Math.max(0, roundMoney(input.paidAmount || 0)));

    const record = {
      id: existing?.id || input.id || generateId('mat'),
      refNo: existing?.refNo || input.refNo || generateRefNo('MAT'),
      projectId: input.projectId,
      name: String(input.name || '').trim(),
      category: input.category || 'other',
      quantity,
      unit: input.unit || 'units',
      unitPrice,
      totalPrice,
      purchaseDate: input.purchaseDate,
      supplierId: input.supplierId !== undefined ? (input.supplierId || null) : (existing?.supplierId || null),
      supplier: String(input.supplier || '').trim(),
      billNumber: String(input.billNumber ?? existing?.billNumber ?? '').trim(),
      paymentStatus,
      paidAmount,
      paymentMethod: input.paymentMethod || existing?.paymentMethod || 'cash',
      attachmentId: input.attachmentId !== undefined ? input.attachmentId : (existing?.attachmentId || null),
      description: String(input.description || '').trim(),
      notes: String(input.notes || '').trim(),
      customFields: normalizeCustomFields(input.customFields !== undefined ? input.customFields : existing?.customFields),
      createdAt: existing?.createdAt || now,
      updatedAt: now,
    };
    await putRecord(STORES.MATERIALS, record);
    if (!skipAudit) {
      await AuditLogRepo.log({
        action: existing ? 'update' : 'create',
        entityType: 'material',
        entityId: record.id,
        projectId: record.projectId,
        title: `${record.refNo} · ${record.name}`,
        previousValues: existing,
        updatedValues: record,
      });
    }
    return record;
  },

  async delete(id) {
    const existing = await this.get(id);
    return runTx([STORES.MATERIALS, STORES.ATTACHMENTS], 'readwrite', async (stores) => {
      await reqToPromise(stores[STORES.MATERIALS].delete(id));
      if (existing?.attachmentId) {
        await reqToPromise(stores[STORES.ATTACHMENTS].delete(existing.attachmentId));
      }
    });
  },
};

export const LabourRepo = {
  async list(projectId = null) {
    const rows = projectId
      ? await getRecordsByIndex(STORES.LABOUR, 'projectId', projectId)
      : await getAllRecords(STORES.LABOUR);
    return rows.sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
  },

  async get(id) {
    return getRecordById(STORES.LABOUR, id);
  },

  async save(input, { skipAudit = false } = {}) {
    const now = new Date().toISOString();
    const existing = input.id ? await this.get(input.id) : null;
    const record = {
      id: existing?.id || input.id || generateId('wrk'),
      refNo: existing?.refNo || input.refNo || generateRefNo('WRK'),
      projectId: input.projectId,
      name: String(input.name || '').trim(),
      designation: String(input.designation || '').trim(),
      phone: String(input.phone || '').trim(),
      wageType: input.wageType || 'daily',
      dailyWage: roundMoney(input.dailyWage || 0),
      monthlyWage: roundMoney(input.monthlyWage || 0),
      contractAmount: roundMoney(input.contractAmount || 0),
      workingDays: Math.max(0, Number(input.workingDays ?? existing?.workingDays ?? 0)),
      attendanceLog: Array.isArray(input.attendanceLog)
        ? input.attendanceLog
        : (existing?.attendanceLog || []),
      notes: String(input.notes || '').trim(),
      customFields: normalizeCustomFields(input.customFields !== undefined ? input.customFields : existing?.customFields),
      createdAt: existing?.createdAt || now,
      updatedAt: now,
    };
    await putRecord(STORES.LABOUR, record);
    if (!skipAudit) {
      await AuditLogRepo.log({
        action: existing ? 'update' : 'create',
        entityType: 'worker',
        entityId: record.id,
        projectId: record.projectId,
        title: `${record.refNo} · ${record.name}`,
        previousValues: existing,
        updatedValues: record,
      });
    }
    return record;
  },

  async markAttendance(workerId, date, status, note = '') {
    const worker = await this.get(workerId);
    if (!worker) throw new DatabaseError('Worker not found', 'NOT_FOUND');
    const log = Array.isArray(worker.attendanceLog) ? [...worker.attendanceLog] : [];
    const existingIdx = log.findIndex((item) => item.date === date);
    const weight = status === 'present' ? 1 : status === 'half' ? 0.5 : 0;
    const prevWeight = existingIdx >= 0
      ? (log[existingIdx].status === 'present' ? 1 : log[existingIdx].status === 'half' ? 0.5 : 0)
      : 0;

    if (existingIdx >= 0) {
      log[existingIdx] = { date, status, note };
    } else {
      log.push({ date, status, note });
    }
    log.sort((a, b) => b.date.localeCompare(a.date));

    const updatedWorkingDays = Math.max(0, roundMoney((worker.workingDays || 0) - prevWeight + weight));
    return this.save({
      ...worker,
      attendanceLog: log,
      workingDays: updatedWorkingDays,
    });
  },

  async deleteCascade(workerId) {
    return runTx([STORES.LABOUR, STORES.PAYMENTS, STORES.ATTACHMENTS], 'readwrite', async (stores) => {
      await reqToPromise(stores[STORES.LABOUR].delete(workerId));
      const idx = stores[STORES.PAYMENTS].index('workerId');
      const payments = await reqToPromise(idx.getAll(workerId));
      for (const p of payments) {
        await reqToPromise(stores[STORES.PAYMENTS].delete(p.id));
        if (p.attachmentId) {
          await reqToPromise(stores[STORES.ATTACHMENTS].delete(p.attachmentId));
        }
      }
    });
  },
};

export const PaymentsRepo = {
  async list(projectId = null) {
    const rows = projectId
      ? await getRecordsByIndex(STORES.PAYMENTS, 'projectId', projectId)
      : await getAllRecords(STORES.PAYMENTS);
    return rows.sort((a, b) => (b.paymentDate || '').localeCompare(a.paymentDate || '') || (b.createdAt || '').localeCompare(a.createdAt || ''));
  },

  async listByWorker(workerId) {
    const rows = await getRecordsByIndex(STORES.PAYMENTS, 'workerId', workerId);
    return rows.sort((a, b) => (b.paymentDate || '').localeCompare(a.paymentDate || '') || (b.createdAt || '').localeCompare(a.createdAt || ''));
  },

  async get(id) {
    return getRecordById(STORES.PAYMENTS, id);
  },

  async save(input, { skipAudit = false } = {}) {
    const now = new Date().toISOString();
    const existing = input.id ? await this.get(input.id) : null;

    if (!existing && input.idempotencyKey) {
      const dupes = await getRecordsByIndex(STORES.PAYMENTS, 'idempotencyKey', input.idempotencyKey);
      if (dupes.length > 0) {
        throw new DatabaseError('Duplicate payment submission prevented.', 'DUPLICATE_PAYMENT');
      }
    }

    const record = {
      id: existing?.id || input.id || generateId('pay'),
      refNo: existing?.refNo || input.refNo || generateRefNo('PAY'),
      projectId: input.projectId,
      workerId: input.workerId,
      paymentDate: input.paymentDate,
      paymentType: input.paymentType || 'wage',
      amount: roundMoney(input.amount || 0),
      paymentMethod: input.paymentMethod || input.method || 'cash',
      description: String(input.description || '').trim(),
      attachmentId: input.attachmentId !== undefined ? input.attachmentId : (existing?.attachmentId || null),
      idempotencyKey: existing?.idempotencyKey || input.idempotencyKey || generateId('ikey'),
      customFields: normalizeCustomFields(input.customFields !== undefined ? input.customFields : existing?.customFields),
      createdAt: existing?.createdAt || now,
      updatedAt: now,
    };
    await putRecord(STORES.PAYMENTS, record);
    if (!skipAudit) {
      await AuditLogRepo.log({
        action: existing ? 'update' : 'create',
        entityType: 'payment',
        entityId: record.id,
        projectId: record.projectId,
        title: `${record.refNo} · Rs. ${record.amount} (${record.paymentType})`,
        previousValues: existing,
        updatedValues: record,
      });
    }
    return record;
  },

  async delete(id) {
    const existing = await this.get(id);
    return runTx([STORES.PAYMENTS, STORES.ATTACHMENTS], 'readwrite', async (stores) => {
      await reqToPromise(stores[STORES.PAYMENTS].delete(id));
      if (existing?.attachmentId) {
        await reqToPromise(stores[STORES.ATTACHMENTS].delete(existing.attachmentId));
      }
    });
  },
};

export const ExpensesRepo = {
  async list(projectId = null) {
    const rows = projectId
      ? await getRecordsByIndex(STORES.EXPENSES, 'projectId', projectId)
      : await getAllRecords(STORES.EXPENSES);
    return rows.sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.createdAt || '').localeCompare(a.createdAt || ''));
  },

  async get(id) {
    return getRecordById(STORES.EXPENSES, id);
  },

  async save(input, { skipAudit = false } = {}) {
    const now = new Date().toISOString();
    const existing = input.id ? await this.get(input.id) : null;
    const record = {
      id: existing?.id || input.id || generateId('exp'),
      refNo: existing?.refNo || input.refNo || generateRefNo('EXP'),
      projectId: input.projectId,
      date: input.date,
      category: input.category || 'miscellaneous',
      description: String(input.description || '').trim(),
      amount: roundMoney(input.amount || 0),
      paymentMethod: input.paymentMethod || input.method || 'cash',
      attachmentId: input.attachmentId !== undefined ? input.attachmentId : (existing?.attachmentId || null),
      notes: String(input.notes || '').trim(),
      customFields: normalizeCustomFields(input.customFields !== undefined ? input.customFields : existing?.customFields),
      createdAt: existing?.createdAt || now,
      updatedAt: now,
    };
    await putRecord(STORES.EXPENSES, record);
    if (!skipAudit) {
      await AuditLogRepo.log({
        action: existing ? 'update' : 'create',
        entityType: 'expense',
        entityId: record.id,
        projectId: record.projectId,
        title: `${record.refNo} · ${record.description}`,
        previousValues: existing,
        updatedValues: record,
      });
    }
    return record;
  },

  async delete(id) {
    const existing = await this.get(id);
    return runTx([STORES.EXPENSES, STORES.ATTACHMENTS], 'readwrite', async (stores) => {
      await reqToPromise(stores[STORES.EXPENSES].delete(id));
      if (existing?.attachmentId) {
        await reqToPromise(stores[STORES.ATTACHMENTS].delete(existing.attachmentId));
      }
    });
  },
};

function computeSyncedFeeStatus(amount, totalPaid) {
  const amt = roundMoney(amount || 0);
  const paid = roundMoney(totalPaid || 0);
  const cappedPaid = Math.min(amt, Math.max(0, paid));
  const remaining = Math.max(0, roundMoney(amt - cappedPaid));
  const status = amt > 0 && cappedPaid >= amt ? 'paid' : cappedPaid > 0 ? 'partial' : 'pending';
  return { paidAmount: cappedPaid, remainingBalance: remaining, paymentStatus: status };
}

export const FeesRepo = {
  async list(projectId = null) {
    const rows = projectId
      ? await getRecordsByIndex(STORES.FEES, 'projectId', projectId)
      : await getAllRecords(STORES.FEES);
    return rows.sort(
      (a, b) => (b.paymentDate || '').localeCompare(a.paymentDate || '') || (b.createdAt || '').localeCompare(a.createdAt || '')
    );
  },

  async get(id) {
    return getRecordById(STORES.FEES, id);
  },

  async save(input, { skipAudit = false, createInitialPayment = true } = {}) {
    const now = new Date().toISOString();
    const existing = input.id ? await this.get(input.id) : null;
    const feeId = existing?.id || input.id || generateId('fee');
    const projectId = input.projectId || existing?.projectId;
    const totalAmount = roundMoney(input.amount || 0);

    const attachmentIds = Array.isArray(input.attachmentIds)
      ? Array.from(new Set(input.attachmentIds.filter(Boolean)))
      : (existing?.attachmentIds ? [...existing.attachmentIds] : (input.attachmentId ? [input.attachmentId] : (existing?.attachmentId ? [existing.attachmentId] : [])));
    const primaryAttachmentId = attachmentIds[0] || input.attachmentId || null;

    // Fetch existing payments strictly belonging to this fee
    const existingPayments = existing ? await getRecordsByIndex(STORES.FEE_PAYMENTS, 'feeId', feeId) : [];
    const existingPaidSum = roundMoney(existingPayments.reduce((s, p) => s + Number(p.amount || 0), 0));

    let initialPaymentRecord = null;
    let derivedPaidSum = existingPaidSum;

    if (createInitialPayment && existingPayments.length === 0) {
      let targetInitPaid = 0;
      if (input.paymentStatus === 'paid') {
        targetInitPaid = totalAmount;
      } else if (input.paymentStatus === 'partial') {
        targetInitPaid = Math.min(totalAmount, Math.max(0, roundMoney(input.paidAmount || 0)));
      }
      if (targetInitPaid > 0) {
        initialPaymentRecord = {
          id: generateId('feepay'),
          refNo: generateRefNo('FPR'),
          feeId,
          projectId,
          amount: targetInitPaid,
          paymentDate: input.paymentDate,
          paymentMethod: input.paymentMethod || 'cash',
          paidTo: String(input.paidTo || '').trim(),
          challanNumber: String(input.challanNumber || '').trim(),
          notes: input.initialPaymentNotes || 'Initial payment',
          idempotencyKey: input.idempotencyKey || `init_${feeId}`,
          createdAt: now,
          updatedAt: now,
        };
        derivedPaidSum = targetInitPaid;
      }
    }

    const { paidAmount, remainingBalance, paymentStatus } = computeSyncedFeeStatus(totalAmount, derivedPaidSum);

    const depositType = input.depositType || existing?.depositType || (input.category === 'security_deposit' ? 'refundable' : 'non_refundable');
    const refundAmount = depositType === 'refunded' ? roundMoney(input.refundAmount ?? paidAmount ?? totalAmount) : 0;

    const record = {
      id: feeId,
      refNo: existing?.refNo || input.refNo || generateRefNo('FEE'),
      projectId,
      category: input.category || existing?.category || 'other_custom',
      authority: input.authority || existing?.authority || 'other',
      customAuthorityName: String(input.customAuthorityName ?? existing?.customAuthorityName ?? '').trim(),
      description: String(input.description || '').trim(),
      challanNumber: String(input.challanNumber ?? existing?.challanNumber ?? '').trim(),
      amount: totalAmount,
      paidAmount,
      remainingBalance,
      paymentDate: input.paymentDate,
      paymentMethod: input.paymentMethod || existing?.paymentMethod || 'cash',
      paidTo: String(input.paidTo ?? existing?.paidTo ?? '').trim(),
      paymentStatus,
      depositType,
      refundDate: depositType === 'refunded' ? (input.refundDate || existing?.refundDate || now.slice(0, 10)) : '',
      refundAmount,
      refundNotes: String(input.refundNotes ?? existing?.refundNotes ?? '').trim(),
      attachmentId: primaryAttachmentId,
      attachmentIds,
      notes: String(input.notes ?? existing?.notes ?? '').trim(),
      customFields: normalizeCustomFields(input.customFields !== undefined ? input.customFields : existing?.customFields),
      createdAt: existing?.createdAt || now,
      updatedAt: now,
    };

    const storesToUse = [STORES.FEES, STORES.FEE_PAYMENTS, STORES.ATTACHMENTS];
    await runTx(storesToUse, 'readwrite', async (stores) => {
      await reqToPromise(stores[STORES.FEES].put(record));
      if (initialPaymentRecord) {
        const dupes = await reqToPromise(stores[STORES.FEE_PAYMENTS].index('idempotencyKey').getAll(initialPaymentRecord.idempotencyKey));
        if (!dupes.length) {
          await reqToPromise(stores[STORES.FEE_PAYMENTS].put(initialPaymentRecord));
        }
      }
      // Keep fee_payments & attachments strictly assigned to record.projectId if project was reassigned on edit
      if (existing && existing.projectId !== projectId) {
        for (const fp of existingPayments) {
          fp.projectId = projectId;
          fp.updatedAt = now;
          await reqToPromise(stores[STORES.FEE_PAYMENTS].put(fp));
        }
        for (const attId of attachmentIds) {
          const att = await reqToPromise(stores[STORES.ATTACHMENTS].get(attId));
          if (att) {
            att.projectId = projectId;
            att.updatedAt = now;
            await reqToPromise(stores[STORES.ATTACHMENTS].put(att));
          }
        }
      }
    });

    if (!skipAudit) {
      await AuditLogRepo.log({
        action: existing ? 'update' : 'create',
        entityType: 'fee',
        entityId: record.id,
        projectId: record.projectId,
        title: `${record.refNo} · ${record.description}`,
        previousValues: existing,
        updatedValues: record,
      });
    }
    return record;
  },

  async markDepositRefunded(feeId, { refundDate, refundAmount, refundNotes = '' } = {}) {
    const existing = await this.get(feeId);
    if (!existing) return null;
    return this.save(
      {
        ...existing,
        depositType: 'refunded',
        refundDate: refundDate || new Date().toISOString().slice(0, 10),
        refundAmount: refundAmount !== undefined ? roundMoney(refundAmount) : (existing.paidAmount || existing.amount),
        refundNotes: String(refundNotes || existing.refundNotes || '').trim(),
      },
      { createInitialPayment: false }
    );
  },

  async syncPaymentTotals(feeId) {
    return runTx([STORES.FEES, STORES.FEE_PAYMENTS], 'readwrite', async (stores) => {
      const fee = await reqToPromise(stores[STORES.FEES].get(feeId));
      if (!fee) return null;
      const payments = await reqToPromise(stores[STORES.FEE_PAYMENTS].index('feeId').getAll(feeId));
      const totalPaid = roundMoney(
        payments.filter((p) => p.projectId === fee.projectId).reduce((s, p) => s + Number(p.amount || 0), 0)
      );
      const { paidAmount, remainingBalance, paymentStatus } = computeSyncedFeeStatus(fee.amount, totalPaid);
      fee.paidAmount = paidAmount;
      fee.remainingBalance = remainingBalance;
      fee.paymentStatus = paymentStatus;
      fee.updatedAt = new Date().toISOString();
      await reqToPromise(stores[STORES.FEES].put(fee));
      return fee;
    });
  },
};

export const FeePaymentsRepo = {
  async list(projectId = null) {
    const rows = projectId
      ? await getRecordsByIndex(STORES.FEE_PAYMENTS, 'projectId', projectId)
      : await getAllRecords(STORES.FEE_PAYMENTS);
    return rows.sort(
      (a, b) => (b.paymentDate || '').localeCompare(a.paymentDate || '') || (b.createdAt || '').localeCompare(a.createdAt || '')
    );
  },

  async listByFee(feeId) {
    const rows = await getRecordsByIndex(STORES.FEE_PAYMENTS, 'feeId', feeId);
    return rows.sort(
      (a, b) => (b.paymentDate || '').localeCompare(a.paymentDate || '') || (b.createdAt || '').localeCompare(a.createdAt || '')
    );
  },

  async get(id) {
    return getRecordById(STORES.FEE_PAYMENTS, id);
  },

  async save(input, { skipAudit = false } = {}) {
    const now = new Date().toISOString();
    const idempotencyKey = input.idempotencyKey || generateId('fpidem');

    const result = await runTx([STORES.FEES, STORES.FEE_PAYMENTS], 'readwrite', async (stores) => {
      const fee = await reqToPromise(stores[STORES.FEES].get(input.feeId));
      if (!fee) throw new DatabaseError('Parent fee record not found.', 'NOT_FOUND');

      if (!input.id) {
        const dupes = await reqToPromise(stores[STORES.FEE_PAYMENTS].index('idempotencyKey').getAll(idempotencyKey));
        if (dupes.length > 0) return { payment: dupes[0], duplicate: true, existing: null, fee };
      }

      const existing = input.id ? await reqToPromise(stores[STORES.FEE_PAYMENTS].get(input.id)) : null;
      const record = {
        id: existing?.id || input.id || generateId('feepay'),
        refNo: existing?.refNo || input.refNo || generateRefNo('FPR'),
        feeId: fee.id,
        projectId: fee.projectId, // Enforce strict project isolation
        amount: roundMoney(input.amount || 0),
        paymentDate: input.paymentDate,
        paymentMethod: input.paymentMethod || existing?.paymentMethod || 'cash',
        paidTo: String(input.paidTo ?? existing?.paidTo ?? fee.paidTo ?? '').trim(),
        challanNumber: String(input.challanNumber ?? existing?.challanNumber ?? fee.challanNumber ?? '').trim(),
        notes: String(input.notes ?? existing?.notes ?? '').trim(),
        idempotencyKey: existing?.idempotencyKey || idempotencyKey,
        createdAt: existing?.createdAt || now,
        updatedAt: now,
      };
      await reqToPromise(stores[STORES.FEE_PAYMENTS].put(record));

      const payments = await reqToPromise(stores[STORES.FEE_PAYMENTS].index('feeId').getAll(fee.id));
      const totalPaid = roundMoney(
        payments.filter((p) => p.projectId === fee.projectId).reduce((s, p) => s + Number(p.amount || 0), 0)
      );
      const { paidAmount, remainingBalance, paymentStatus } = computeSyncedFeeStatus(fee.amount, totalPaid);
      fee.paidAmount = paidAmount;
      fee.remainingBalance = remainingBalance;
      fee.paymentStatus = paymentStatus;
      fee.updatedAt = now;
      await reqToPromise(stores[STORES.FEES].put(fee));

      return { payment: record, duplicate: false, existing, fee };
    });

    if (!result.duplicate && !skipAudit) {
      await AuditLogRepo.log({
        action: result.existing ? 'update' : 'create',
        entityType: 'fee_payment',
        entityId: result.payment.id,
        projectId: result.payment.projectId,
        title: `${result.payment.refNo} · ${result.fee.description} — Rs. ${result.payment.amount}`,
        previousValues: result.existing,
        updatedValues: result.payment,
      });
    }
    return result.payment;
  },
};

export const AttachmentsRepo = {
  async list(projectId = null) {
    const rows = projectId
      ? await getRecordsByIndex(STORES.ATTACHMENTS, 'projectId', projectId)
      : await getAllRecords(STORES.ATTACHMENTS);
    return rows.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  },

  async get(id) {
    return getRecordById(STORES.ATTACHMENTS, id);
  },

  async save(input, { skipAudit = false } = {}) {
    const now = new Date().toISOString();
    const existing = input.id ? await this.get(input.id) : null;
    const record = {
      id: existing?.id || input.id || generateId('att'),
      refNo: existing?.refNo || input.refNo || generateRefNo('RCP'),
      projectId: input.projectId !== undefined ? input.projectId : (existing?.projectId || null),
      type: input.type || existing?.type || 'site_photo',
      linkedEntityType: input.linkedEntityType !== undefined ? input.linkedEntityType : (existing?.linkedEntityType || null),
      linkedEntityId: input.linkedEntityId !== undefined ? input.linkedEntityId : (existing?.linkedEntityId || null),
      fileName: input.fileName || existing?.fileName || 'photo.jpg',
      mimeType: input.mimeType || existing?.mimeType || 'image/jpeg',
      dataUrl: input.dataUrl || existing?.dataUrl,
      thumbnailUrl: input.thumbnailUrl || input.dataUrl || existing?.thumbnailUrl,
      originalSize: Number(input.originalSize ?? existing?.originalSize ?? 0),
      optimizedSize: Number(input.optimizedSize ?? existing?.optimizedSize ?? 0),
      width: Number(input.width ?? existing?.width ?? 0),
      height: Number(input.height ?? existing?.height ?? 0),
      caption: String(input.caption ?? existing?.caption ?? '').trim(),
      createdAt: existing?.createdAt || input.createdAt || now,
      updatedAt: now,
    };
    await putRecord(STORES.ATTACHMENTS, record);
    if (!skipAudit) {
      await AuditLogRepo.log({
        action: existing ? 'update' : 'create',
        entityType: 'attachment',
        entityId: record.id,
        projectId: record.projectId,
        title: `${record.refNo} · ${record.caption || record.fileName}`,
        previousValues: existing,
        updatedValues: record,
      });
    }
    return record;
  },

  async delete(id) {
    const att = await this.get(id);
    return runTx(
      [STORES.ATTACHMENTS, STORES.MATERIALS, STORES.PAYMENTS, STORES.EXPENSES, STORES.FEES, STORES.PROJECTS, STORES.SUPPLIER_BILLS],
      'readwrite',
      async (stores) => {
        await reqToPromise(stores[STORES.ATTACHMENTS].delete(id));
        if (att?.linkedEntityId && att?.linkedEntityType) {
          const map = {
            material: STORES.MATERIALS,
            payment: STORES.PAYMENTS,
            expense: STORES.EXPENSES,
            fee: STORES.FEES,
            project: STORES.PROJECTS,
            supplier_bill: STORES.SUPPLIER_BILLS,
          };
          const targetStore = map[att.linkedEntityType];
          if (targetStore) {
            const parent = await reqToPromise(stores[targetStore].get(att.linkedEntityId));
            if (parent) {
              let changed = false;
              if (att.linkedEntityType === 'project' && parent.coverAttachmentId === id) {
                parent.coverAttachmentId = null;
                changed = true;
              } else if (att.linkedEntityType === 'fee') {
                if (Array.isArray(parent.attachmentIds) && parent.attachmentIds.includes(id)) {
                  parent.attachmentIds = parent.attachmentIds.filter((x) => x !== id);
                  changed = true;
                }
                if (parent.attachmentId === id) {
                  parent.attachmentId = parent.attachmentIds?.[0] || null;
                  changed = true;
                }
              } else if (parent.attachmentId === id) {
                parent.attachmentId = null;
                changed = true;
              }
              if (changed) await reqToPromise(stores[targetStore].put(parent));
            }
          }
        }
      }
    );
  },
};

export const SuppliersRepo = {
  async list() {
    const rows = await getAllRecords(STORES.SUPPLIERS);
    return rows.sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
  },

  async get(id) {
    return getRecordById(STORES.SUPPLIERS, id);
  },

  async save(input, { skipAudit = false } = {}) {
    const now = new Date().toISOString();
    const existing = input.id ? await this.get(input.id) : null;
    const record = {
      id: existing?.id || input.id || generateId('sup'),
      refNo: existing?.refNo || input.refNo || generateRefNo(input.type === 'contractor' ? 'CTR' : 'SUP'),
      type: input.type || existing?.type || 'supplier', // 'supplier' | 'contractor'
      name: String(input.name || '').trim(),
      tradeCategory: String(input.tradeCategory || '').trim(),
      contactPerson: String(input.contactPerson || '').trim(),
      phone: String(input.phone || '').trim(),
      address: String(input.address || '').trim(),
      notes: String(input.notes || '').trim(),
      customFields: normalizeCustomFields(input.customFields !== undefined ? input.customFields : existing?.customFields),
      createdAt: existing?.createdAt || now,
      updatedAt: now,
    };
    await putRecord(STORES.SUPPLIERS, record);
    if (!skipAudit) {
      await AuditLogRepo.log({
        action: existing ? 'update' : 'create',
        entityType: 'supplier',
        entityId: record.id,
        title: `${record.refNo} · ${record.name}`,
        previousValues: existing,
        updatedValues: record,
      });
    }
    return record;
  },
};

export const SupplierBillsRepo = {
  async list(supplierId = null) {
    const rows = supplierId
      ? await getRecordsByIndex(STORES.SUPPLIER_BILLS, 'supplierId', supplierId)
      : await getAllRecords(STORES.SUPPLIER_BILLS);
    return rows.sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.createdAt || '').localeCompare(a.createdAt || ''));
  },

  async get(id) {
    return getRecordById(STORES.SUPPLIER_BILLS, id);
  },

  async save(input, { skipAudit = false } = {}) {
    const now = new Date().toISOString();
    const existing = input.id ? await this.get(input.id) : null;
    const totalAmount = roundMoney(input.totalAmount || 0);
    const paymentStatus = input.paymentStatus || 'unpaid';
    const initialPaid =
      paymentStatus === 'paid'
        ? totalAmount
        : paymentStatus === 'unpaid'
        ? 0
        : Math.min(totalAmount, Math.max(0, roundMoney(input.paidAmount || 0)));

    const record = {
      id: existing?.id || input.id || generateId('bil'),
      refNo: existing?.refNo || input.refNo || generateRefNo('BIL'),
      supplierId: input.supplierId,
      projectId: input.projectId,
      date: input.date,
      billNumber: String(input.billNumber || '').trim(),
      title: String(input.title || '').trim(),
      totalAmount,
      paidAmount: initialPaid,
      paymentStatus,
      dueDate: input.dueDate || '',
      attachmentId: input.attachmentId !== undefined ? input.attachmentId : (existing?.attachmentId || null),
      notes: String(input.notes || '').trim(),
      customFields: normalizeCustomFields(input.customFields !== undefined ? input.customFields : existing?.customFields),
      createdAt: existing?.createdAt || now,
      updatedAt: now,
    };
    await putRecord(STORES.SUPPLIER_BILLS, record);
    if (!skipAudit) {
      await AuditLogRepo.log({
        action: existing ? 'update' : 'create',
        entityType: 'supplier_bill',
        entityId: record.id,
        projectId: record.projectId,
        title: `${record.refNo} · ${record.title}`,
        previousValues: existing,
        updatedValues: record,
      });
    }
    return record;
  },
};

export const SupplierPaymentsRepo = {
  async list(supplierId = null) {
    const rows = supplierId
      ? await getRecordsByIndex(STORES.SUPPLIER_PAYMENTS, 'supplierId', supplierId)
      : await getAllRecords(STORES.SUPPLIER_PAYMENTS);
    return rows.sort((a, b) => (b.paymentDate || '').localeCompare(a.paymentDate || '') || (b.createdAt || '').localeCompare(a.createdAt || ''));
  },

  async get(id) {
    return getRecordById(STORES.SUPPLIER_PAYMENTS, id);
  },

  async save(input, { skipAudit = false } = {}) {
    const now = new Date().toISOString();
    const existing = input.id ? await this.get(input.id) : null;
    if (!existing && input.idempotencyKey) {
      const dupes = await getRecordsByIndex(STORES.SUPPLIER_PAYMENTS, 'idempotencyKey', input.idempotencyKey);
      if (dupes.length > 0) {
        throw new DatabaseError('Duplicate supplier payment prevented.', 'DUPLICATE_PAYMENT');
      }
    }

    const record = {
      id: existing?.id || input.id || generateId('spy'),
      refNo: existing?.refNo || input.refNo || generateRefNo('SPY'),
      supplierId: input.supplierId,
      billId: input.billId || null,
      projectId: input.projectId || null,
      paymentDate: input.paymentDate,
      paymentType: input.paymentType || 'partial', // 'advance' | 'partial' | 'settlement'
      amount: roundMoney(input.amount || 0),
      paymentMethod: input.paymentMethod || 'cash',
      attachmentId: input.attachmentId !== undefined ? input.attachmentId : (existing?.attachmentId || null),
      notes: String(input.notes || '').trim(),
      idempotencyKey: existing?.idempotencyKey || input.idempotencyKey || generateId('spkey'),
      createdAt: existing?.createdAt || now,
      updatedAt: now,
    };
    await putRecord(STORES.SUPPLIER_PAYMENTS, record);
    if (!skipAudit) {
      await AuditLogRepo.log({
        action: existing ? 'update' : 'create',
        entityType: 'supplier_payment',
        entityId: record.id,
        projectId: record.projectId,
        title: `${record.refNo} · Rs. ${record.amount} (${record.paymentType})`,
        previousValues: existing,
        updatedValues: record,
      });
    }
    return record;
  },
};

export const RemindersRepo = {
  async list() {
    const rows = await getAllRecords(STORES.REMINDERS);
    return rows.sort((a, b) => {
      if ((a.status === 'done') !== (b.status === 'done')) return a.status === 'done' ? 1 : -1;
      return (a.dueDate || '').localeCompare(b.dueDate || '');
    });
  },

  async get(id) {
    return getRecordById(STORES.REMINDERS, id);
  },

  async save(input, { skipAudit = false } = {}) {
    const now = new Date().toISOString();
    const existing = input.id ? await this.get(input.id) : null;
    const record = {
      id: existing?.id || input.id || generateId('rem'),
      refNo: existing?.refNo || input.refNo || generateRefNo('REM'),
      type: input.type || existing?.type || 'task', // 'payment' | 'delivery' | 'deadline' | 'task'
      title: String(input.title || '').trim(),
      projectId: input.projectId !== undefined ? (input.projectId || null) : (existing?.projectId || null),
      dueDate: input.dueDate,
      priority: input.priority || existing?.priority || 'medium', // 'high' | 'medium' | 'low'
      status: input.status || existing?.status || 'pending', // 'pending' | 'done'
      notes: String(input.notes || '').trim(),
      completedAt: input.status === 'done' ? (existing?.completedAt || now) : null,
      createdAt: existing?.createdAt || now,
      updatedAt: now,
    };
    await putRecord(STORES.REMINDERS, record);
    if (!skipAudit) {
      await AuditLogRepo.log({
        action: existing ? 'update' : 'create',
        entityType: 'reminder',
        entityId: record.id,
        projectId: record.projectId,
        title: `${record.refNo} · ${record.title}`,
        previousValues: existing,
        updatedValues: record,
      });
    }
    return record;
  },
};

export const BackupsRepo = {
  async list() {
    const rows = await getAllRecords(STORES.BACKUPS);
    return rows.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  },

  async log(entry) {
    const record = {
      id: entry.id || generateId('bak'),
      backupType: entry.backupType || 'full_export',
      projectId: entry.projectId || null,
      projectName: entry.projectName || null,
      fileName: entry.fileName || '',
      sizeBytes: Number(entry.sizeBytes || 0),
      counts: entry.counts || {},
      createdAt: new Date().toISOString(),
    };
    await putRecord(STORES.BACKUPS, record);
    return record;
  },
};

export const TrashRepo = {
  async list() {
    const rows = await getAllRecords(STORES.TRASH);
    return rows.sort((a, b) => (b.deletedAt || '').localeCompare(a.deletedAt || ''));
  },

  async get(id) {
    return getRecordById(STORES.TRASH, id);
  },

  async moveProjectToTrash(projectId) {
    const allStores = [
      STORES.PROJECTS,
      STORES.MATERIALS,
      STORES.LABOUR,
      STORES.PAYMENTS,
      STORES.EXPENSES,
      STORES.FEES,
      STORES.FEE_PAYMENTS,
      STORES.ATTACHMENTS,
      STORES.TRASH,
    ];
    const entry = await runTx(allStores, 'readwrite', async (stores) => {
      const project = await reqToPromise(stores[STORES.PROJECTS].get(projectId));
      if (!project) return null;

      const materials = await reqToPromise(stores[STORES.MATERIALS].index('projectId').getAll(projectId));
      const labour = await reqToPromise(stores[STORES.LABOUR].index('projectId').getAll(projectId));
      const payments = await reqToPromise(stores[STORES.PAYMENTS].index('projectId').getAll(projectId));
      const expenses = await reqToPromise(stores[STORES.EXPENSES].index('projectId').getAll(projectId));
      const fees = await reqToPromise(stores[STORES.FEES].index('projectId').getAll(projectId));
      const feePayments = await reqToPromise(stores[STORES.FEE_PAYMENTS].index('projectId').getAll(projectId));
      const attachments = await reqToPromise(stores[STORES.ATTACHMENTS].index('projectId').getAll(projectId));

      await reqToPromise(stores[STORES.PROJECTS].delete(projectId));
      for (const r of materials) await reqToPromise(stores[STORES.MATERIALS].delete(r.id));
      for (const r of labour) await reqToPromise(stores[STORES.LABOUR].delete(r.id));
      for (const r of payments) await reqToPromise(stores[STORES.PAYMENTS].delete(r.id));
      for (const r of expenses) await reqToPromise(stores[STORES.EXPENSES].delete(r.id));
      for (const r of fees) await reqToPromise(stores[STORES.FEES].delete(r.id));
      for (const r of feePayments) await reqToPromise(stores[STORES.FEE_PAYMENTS].delete(r.id));
      for (const r of attachments) await reqToPromise(stores[STORES.ATTACHMENTS].delete(r.id));

      const res = {
        id: generateId('trash'),
        entityType: 'project',
        title: `${project.houseNumber} — ${project.name}`,
        subtitle: `${project.clientName} · ${materials.length} mat, ${labour.length} wrk, ${payments.length} pay, ${expenses.length} exp, ${fees.length} fees`,
        projectId: project.id,
        deletedAt: new Date().toISOString(),
        records: { projects: [project], materials, labour, payments, expenses, fees, fee_payments: feePayments, attachments },
      };
      await reqToPromise(stores[STORES.TRASH].put(res));
      return res;
    });
    if (entry) {
      await AuditLogRepo.log({
        action: 'delete',
        entityType: 'project',
        entityId: projectId,
        projectId,
        title: entry.title,
        previousValues: entry.records?.projects?.[0] || null,
      });
    }
    return entry;
  },

  async moveMaterialToTrash(id) {
    const entry = await runTx([STORES.MATERIALS, STORES.ATTACHMENTS, STORES.TRASH], 'readwrite', async (stores) => {
      const mat = await reqToPromise(stores[STORES.MATERIALS].get(id));
      if (!mat) return null;
      const attachments = [];
      if (mat.attachmentId) {
        const att = await reqToPromise(stores[STORES.ATTACHMENTS].get(mat.attachmentId));
        if (att) {
          attachments.push(att);
          await reqToPromise(stores[STORES.ATTACHMENTS].delete(att.id));
        }
      }
      await reqToPromise(stores[STORES.MATERIALS].delete(id));
      const res = {
        id: generateId('trash'),
        entityType: 'material',
        title: mat.name,
        subtitle: `${mat.quantity} ${mat.unit} · Rs. ${mat.totalPrice}`,
        projectId: mat.projectId,
        deletedAt: new Date().toISOString(),
        records: { materials: [mat], attachments },
      };
      await reqToPromise(stores[STORES.TRASH].put(res));
      return res;
    });
    if (entry) {
      await AuditLogRepo.log({
        action: 'delete',
        entityType: 'material',
        entityId: id,
        projectId: entry.projectId,
        title: entry.title,
        previousValues: entry.records?.materials?.[0] || null,
      });
    }
    return entry;
  },

  async moveWorkerToTrash(workerId) {
    const entry = await runTx([STORES.LABOUR, STORES.PAYMENTS, STORES.ATTACHMENTS, STORES.TRASH], 'readwrite', async (stores) => {
      const worker = await reqToPromise(stores[STORES.LABOUR].get(workerId));
      if (!worker) return null;
      const payments = await reqToPromise(stores[STORES.PAYMENTS].index('workerId').getAll(workerId));
      const attachments = [];
      for (const p of payments) {
        await reqToPromise(stores[STORES.PAYMENTS].delete(p.id));
        if (p.attachmentId) {
          const att = await reqToPromise(stores[STORES.ATTACHMENTS].get(p.attachmentId));
          if (att) {
            attachments.push(att);
            await reqToPromise(stores[STORES.ATTACHMENTS].delete(att.id));
          }
        }
      }
      await reqToPromise(stores[STORES.LABOUR].delete(workerId));
      const res = {
        id: generateId('trash'),
        entityType: 'worker',
        title: `${worker.name} (${worker.designation})`,
        subtitle: `${payments.length} payment record(s)`,
        projectId: worker.projectId,
        deletedAt: new Date().toISOString(),
        records: { labour: [worker], payments, attachments },
      };
      await reqToPromise(stores[STORES.TRASH].put(res));
      return res;
    });
    if (entry) {
      await AuditLogRepo.log({
        action: 'delete',
        entityType: 'worker',
        entityId: workerId,
        projectId: entry.projectId,
        title: entry.title,
        previousValues: entry.records?.labour?.[0] || null,
      });
    }
    return entry;
  },

  async movePaymentToTrash(id) {
    const entry = await runTx([STORES.PAYMENTS, STORES.ATTACHMENTS, STORES.TRASH], 'readwrite', async (stores) => {
      const pay = await reqToPromise(stores[STORES.PAYMENTS].get(id));
      if (!pay) return null;
      const attachments = [];
      if (pay.attachmentId) {
        const att = await reqToPromise(stores[STORES.ATTACHMENTS].get(pay.attachmentId));
        if (att) {
          attachments.push(att);
          await reqToPromise(stores[STORES.ATTACHMENTS].delete(att.id));
        }
      }
      await reqToPromise(stores[STORES.PAYMENTS].delete(id));
      const res = {
        id: generateId('trash'),
        entityType: 'payment',
        title: `${pay.paymentType.toUpperCase()} — Rs. ${pay.amount}`,
        subtitle: pay.description || pay.paymentDate,
        projectId: pay.projectId,
        deletedAt: new Date().toISOString(),
        records: { payments: [pay], attachments },
      };
      await reqToPromise(stores[STORES.TRASH].put(res));
      return res;
    });
    if (entry) {
      await AuditLogRepo.log({
        action: 'delete',
        entityType: 'payment',
        entityId: id,
        projectId: entry.projectId,
        title: entry.title,
        previousValues: entry.records?.payments?.[0] || null,
      });
    }
    return entry;
  },

  async moveExpenseToTrash(id) {
    const entry = await runTx([STORES.EXPENSES, STORES.ATTACHMENTS, STORES.TRASH], 'readwrite', async (stores) => {
      const exp = await reqToPromise(stores[STORES.EXPENSES].get(id));
      if (!exp) return null;
      const attachments = [];
      if (exp.attachmentId) {
        const att = await reqToPromise(stores[STORES.ATTACHMENTS].get(exp.attachmentId));
        if (att) {
          attachments.push(att);
          await reqToPromise(stores[STORES.ATTACHMENTS].delete(att.id));
        }
      }
      await reqToPromise(stores[STORES.EXPENSES].delete(id));
      const res = {
        id: generateId('trash'),
        entityType: 'expense',
        title: exp.description,
        subtitle: `${exp.category} · Rs. ${exp.amount}`,
        projectId: exp.projectId,
        deletedAt: new Date().toISOString(),
        records: { expenses: [exp], attachments },
      };
      await reqToPromise(stores[STORES.TRASH].put(res));
      return res;
    });
    if (entry) {
      await AuditLogRepo.log({
        action: 'delete',
        entityType: 'expense',
        entityId: id,
        projectId: entry.projectId,
        title: entry.title,
        previousValues: entry.records?.expenses?.[0] || null,
      });
    }
    return entry;
  },

  async moveFeeToTrash(id) {
    const entry = await runTx(
      [STORES.FEES, STORES.FEE_PAYMENTS, STORES.ATTACHMENTS, STORES.TRASH],
      'readwrite',
      async (stores) => {
        const fee = await reqToPromise(stores[STORES.FEES].get(id));
        if (!fee) return null;
        const feePayments = await reqToPromise(stores[STORES.FEE_PAYMENTS].index('feeId').getAll(id));
        for (const fp of feePayments) {
          await reqToPromise(stores[STORES.FEE_PAYMENTS].delete(fp.id));
        }
        const attIdSet = new Set([...(fee.attachmentIds || []), ...(fee.attachmentId ? [fee.attachmentId] : [])]);
        const attachments = [];
        for (const attId of attIdSet) {
          const att = await reqToPromise(stores[STORES.ATTACHMENTS].get(attId));
          if (att) {
            attachments.push(att);
            await reqToPromise(stores[STORES.ATTACHMENTS].delete(att.id));
          }
        }
        await reqToPromise(stores[STORES.FEES].delete(id));
        const res = {
          id: generateId('trash'),
          entityType: 'fee',
          title: `${fee.refNo} · ${fee.description}`,
          subtitle: `Rs. ${fee.amount} · ${feePayments.length} payment(s)`,
          projectId: fee.projectId,
          deletedAt: new Date().toISOString(),
          records: { fees: [fee], fee_payments: feePayments, attachments },
        };
        await reqToPromise(stores[STORES.TRASH].put(res));
        return res;
      }
    );
    if (entry) {
      await AuditLogRepo.log({
        action: 'delete',
        entityType: 'fee',
        entityId: id,
        projectId: entry.projectId,
        title: entry.title,
        previousValues: entry.records?.fees?.[0] || null,
      });
    }
    return entry;
  },

  async moveFeePaymentToTrash(id) {
    const entry = await runTx([STORES.FEE_PAYMENTS, STORES.FEES, STORES.TRASH], 'readwrite', async (stores) => {
      const fp = await reqToPromise(stores[STORES.FEE_PAYMENTS].get(id));
      if (!fp) return null;
      await reqToPromise(stores[STORES.FEE_PAYMENTS].delete(id));
      const fee = await reqToPromise(stores[STORES.FEES].get(fp.feeId));
      if (fee) {
        const remainingPayments = await reqToPromise(stores[STORES.FEE_PAYMENTS].index('feeId').getAll(fee.id));
        const totalPaid = roundMoney(
          remainingPayments.filter((p) => p.projectId === fee.projectId).reduce((s, p) => s + Number(p.amount || 0), 0)
        );
        const synced = computeSyncedFeeStatus(fee.amount, totalPaid);
        fee.paidAmount = synced.paidAmount;
        fee.remainingBalance = synced.remainingBalance;
        fee.paymentStatus = synced.paymentStatus;
        fee.updatedAt = new Date().toISOString();
        await reqToPromise(stores[STORES.FEES].put(fee));
      }
      const res = {
        id: generateId('trash'),
        entityType: 'fee_payment',
        title: `Fee Payment — Rs. ${fp.amount}`,
        subtitle: `${fp.paymentDate} · ${fp.paymentMethod || 'cash'}`,
        projectId: fp.projectId,
        deletedAt: new Date().toISOString(),
        records: { fee_payments: [fp] },
      };
      await reqToPromise(stores[STORES.TRASH].put(res));
      return res;
    });
    if (entry) {
      await AuditLogRepo.log({
        action: 'delete',
        entityType: 'fee_payment',
        entityId: id,
        projectId: entry.projectId,
        title: entry.title,
        previousValues: entry.records?.fee_payments?.[0] || null,
      });
    }
    return entry;
  },

  async moveAttachmentToTrash(id) {
    const entry = await runTx(
      [STORES.ATTACHMENTS, STORES.MATERIALS, STORES.PAYMENTS, STORES.EXPENSES, STORES.FEES, STORES.PROJECTS, STORES.SUPPLIER_BILLS, STORES.TRASH],
      'readwrite',
      async (stores) => {
        const att = await reqToPromise(stores[STORES.ATTACHMENTS].get(id));
        if (!att) return null;
        await reqToPromise(stores[STORES.ATTACHMENTS].delete(id));
        if (att.linkedEntityId && att.linkedEntityType) {
          const map = {
            material: STORES.MATERIALS,
            payment: STORES.PAYMENTS,
            expense: STORES.EXPENSES,
            fee: STORES.FEES,
            project: STORES.PROJECTS,
            supplier_bill: STORES.SUPPLIER_BILLS,
          };
          const targetStore = map[att.linkedEntityType];
          if (targetStore) {
            const parent = await reqToPromise(stores[targetStore].get(att.linkedEntityId));
            if (parent) {
              if (att.linkedEntityType === 'project' && parent.coverAttachmentId === id) {
                parent.coverAttachmentId = null;
                await reqToPromise(stores[targetStore].put(parent));
              } else if (att.linkedEntityType === 'fee') {
                if (Array.isArray(parent.attachmentIds)) {
                  parent.attachmentIds = parent.attachmentIds.filter((x) => x !== id);
                }
                if (parent.attachmentId === id) {
                  parent.attachmentId = parent.attachmentIds?.[0] || null;
                }
                await reqToPromise(stores[targetStore].put(parent));
              } else if (parent.attachmentId === id) {
                parent.attachmentId = null;
                await reqToPromise(stores[targetStore].put(parent));
              }
            }
          }
        }
        const res = {
          id: generateId('trash'),
          entityType: 'attachment',
          title: att.caption || att.fileName || 'Photo / Receipt',
          subtitle: `${att.type} · ${att.fileName}`,
          projectId: att.projectId,
          deletedAt: new Date().toISOString(),
          records: { attachments: [att] },
        };
        await reqToPromise(stores[STORES.TRASH].put(res));
        return res;
      }
    );
    if (entry) {
      await AuditLogRepo.log({
        action: 'delete',
        entityType: 'attachment',
        entityId: id,
        projectId: entry.projectId,
        title: entry.title,
        previousValues: entry.records?.attachments?.[0] || null,
      });
    }
    return entry;
  },

  async moveSupplierToTrash(supplierId) {
    const entry = await runTx(
      [STORES.SUPPLIERS, STORES.SUPPLIER_BILLS, STORES.SUPPLIER_PAYMENTS, STORES.ATTACHMENTS, STORES.TRASH],
      'readwrite',
      async (stores) => {
        const sup = await reqToPromise(stores[STORES.SUPPLIERS].get(supplierId));
        if (!sup) return null;
        const bills = await reqToPromise(stores[STORES.SUPPLIER_BILLS].index('supplierId').getAll(supplierId));
        const payments = await reqToPromise(stores[STORES.SUPPLIER_PAYMENTS].index('supplierId').getAll(supplierId));
        const attachments = [];
        for (const b of bills) {
          await reqToPromise(stores[STORES.SUPPLIER_BILLS].delete(b.id));
          if (b.attachmentId) {
            const att = await reqToPromise(stores[STORES.ATTACHMENTS].get(b.attachmentId));
            if (att) {
              attachments.push(att);
              await reqToPromise(stores[STORES.ATTACHMENTS].delete(att.id));
            }
          }
        }
        for (const p of payments) {
          await reqToPromise(stores[STORES.SUPPLIER_PAYMENTS].delete(p.id));
        }
        await reqToPromise(stores[STORES.SUPPLIERS].delete(supplierId));
        const res = {
          id: generateId('trash'),
          entityType: 'supplier',
          title: `${sup.name} (${sup.type})`,
          subtitle: `${bills.length} bill(s) · ${payments.length} payout(s)`,
          projectId: null,
          deletedAt: new Date().toISOString(),
          records: { suppliers: [sup], supplier_bills: bills, supplier_payments: payments, attachments },
        };
        await reqToPromise(stores[STORES.TRASH].put(res));
        return res;
      }
    );
    if (entry) {
      await AuditLogRepo.log({ action: 'delete', entityType: 'supplier', entityId: supplierId, title: entry.title, previousValues: entry.records?.suppliers?.[0] });
    }
    return entry;
  },

  async moveSupplierBillToTrash(id) {
    const entry = await runTx([STORES.SUPPLIER_BILLS, STORES.ATTACHMENTS, STORES.TRASH], 'readwrite', async (stores) => {
      const bill = await reqToPromise(stores[STORES.SUPPLIER_BILLS].get(id));
      if (!bill) return null;
      const attachments = [];
      if (bill.attachmentId) {
        const att = await reqToPromise(stores[STORES.ATTACHMENTS].get(bill.attachmentId));
        if (att) {
          attachments.push(att);
          await reqToPromise(stores[STORES.ATTACHMENTS].delete(att.id));
        }
      }
      await reqToPromise(stores[STORES.SUPPLIER_BILLS].delete(id));
      const res = {
        id: generateId('trash'),
        entityType: 'supplier_bill',
        title: bill.title,
        subtitle: `Rs. ${bill.totalAmount} · ${bill.date}`,
        projectId: bill.projectId,
        deletedAt: new Date().toISOString(),
        records: { supplier_bills: [bill], attachments },
      };
      await reqToPromise(stores[STORES.TRASH].put(res));
      return res;
    });
    if (entry) {
      await AuditLogRepo.log({ action: 'delete', entityType: 'supplier_bill', entityId: id, projectId: entry.projectId, title: entry.title, previousValues: entry.records?.supplier_bills?.[0] });
    }
    return entry;
  },

  async moveSupplierPaymentToTrash(id) {
    const entry = await runTx([STORES.SUPPLIER_PAYMENTS, STORES.TRASH], 'readwrite', async (stores) => {
      const sp = await reqToPromise(stores[STORES.SUPPLIER_PAYMENTS].get(id));
      if (!sp) return null;
      await reqToPromise(stores[STORES.SUPPLIER_PAYMENTS].delete(id));
      const res = {
        id: generateId('trash'),
        entityType: 'supplier_payment',
        title: `Supplier Payout — Rs. ${sp.amount}`,
        subtitle: `${sp.paymentType} · ${sp.paymentDate}`,
        projectId: sp.projectId,
        deletedAt: new Date().toISOString(),
        records: { supplier_payments: [sp] },
      };
      await reqToPromise(stores[STORES.TRASH].put(res));
      return res;
    });
    if (entry) {
      await AuditLogRepo.log({ action: 'delete', entityType: 'supplier_payment', entityId: id, projectId: entry.projectId, title: entry.title, previousValues: entry.records?.supplier_payments?.[0] });
    }
    return entry;
  },

  async moveReminderToTrash(id) {
    const entry = await runTx([STORES.REMINDERS, STORES.TRASH], 'readwrite', async (stores) => {
      const rem = await reqToPromise(stores[STORES.REMINDERS].get(id));
      if (!rem) return null;
      await reqToPromise(stores[STORES.REMINDERS].delete(id));
      const res = {
        id: generateId('trash'),
        entityType: 'reminder',
        title: rem.title,
        subtitle: `${rem.type} · Due ${rem.dueDate}`,
        projectId: rem.projectId,
        deletedAt: new Date().toISOString(),
        records: { reminders: [rem] },
      };
      await reqToPromise(stores[STORES.TRASH].put(res));
      return res;
    });
    if (entry) {
      await AuditLogRepo.log({ action: 'delete', entityType: 'reminder', entityId: id, projectId: entry.projectId, title: entry.title, previousValues: entry.records?.reminders?.[0] });
    }
    return entry;
  },

  async restore(trashId) {
    const allStores = [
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
      STORES.TRASH,
    ];
    const restoredEntry = await runTx(allStores, 'readwrite', async (stores) => {
      const entry = await reqToPromise(stores[STORES.TRASH].get(trashId));
      if (!entry) throw new DatabaseError('Deleted item no longer exists in Recently Deleted.', 'NOT_FOUND');
      const rec = entry.records || {};

      const restoringProjectIds = new Set((rec.projects || []).map((p) => p.id));
      if (entry.projectId && !restoringProjectIds.has(entry.projectId) && entry.entityType !== 'reminder' && entry.entityType !== 'supplier_payment') {
        const existingParent = await reqToPromise(stores[STORES.PROJECTS].get(entry.projectId));
        if (!existingParent) {
          throw new DatabaseError(
            'Parent project was deleted. Please restore the parent project first before restoring this item.',
            'MISSING_PARENT_PROJECT'
          );
        }
      }

      const restoringFeeIds = new Set((rec.fees || []).map((f) => f.id));
      for (const fp of rec.fee_payments || []) {
        if (!restoringFeeIds.has(fp.feeId)) {
          const existingFee = await reqToPromise(stores[STORES.FEES].get(fp.feeId));
          if (!existingFee) {
            throw new DatabaseError(
              'Parent fee record for this payment was deleted. Please restore the fee record first.',
              'MISSING_PARENT_FEE'
            );
          }
        }
      }

      const restoringWorkerIds = new Set((rec.labour || []).map((w) => w.id));
      for (const pay of rec.payments || []) {
        if (!restoringWorkerIds.has(pay.workerId)) {
          const existingWorker = await reqToPromise(stores[STORES.LABOUR].get(pay.workerId));
          if (!existingWorker) {
            throw new DatabaseError(
              'Worker profile for this payment was deleted. Please restore the worker first.',
              'MISSING_PARENT_WORKER'
            );
          }
        }
      }

      const restoringSupplierIds = new Set((rec.suppliers || []).map((s) => s.id));
      for (const sb of rec.supplier_bills || []) {
        if (!restoringSupplierIds.has(sb.supplierId)) {
          const sup = await reqToPromise(stores[STORES.SUPPLIERS].get(sb.supplierId));
          if (!sup) {
            throw new DatabaseError('Supplier/contractor for this bill was deleted. Restore them first.', 'MISSING_PARENT_SUPPLIER');
          }
        }
      }

      for (const p of rec.projects || []) await reqToPromise(stores[STORES.PROJECTS].put(p));
      for (const m of rec.materials || []) await reqToPromise(stores[STORES.MATERIALS].put(m));
      for (const w of rec.labour || []) await reqToPromise(stores[STORES.LABOUR].put(w));
      for (const pay of rec.payments || []) {
        if (pay.idempotencyKey) {
          const dupes = await reqToPromise(stores[STORES.PAYMENTS].index('idempotencyKey').getAll(pay.idempotencyKey));
          if (dupes.some((d) => d.id !== pay.id)) continue;
        }
        await reqToPromise(stores[STORES.PAYMENTS].put(pay));
      }
      for (const e of rec.expenses || []) await reqToPromise(stores[STORES.EXPENSES].put(e));
      for (const f of rec.fees || []) await reqToPromise(stores[STORES.FEES].put(f));
      const touchedFeeIds = new Set();
      for (const fp of rec.fee_payments || []) {
        if (fp.idempotencyKey) {
          const dupes = await reqToPromise(stores[STORES.FEE_PAYMENTS].index('idempotencyKey').getAll(fp.idempotencyKey));
          if (dupes.some((d) => d.id !== fp.id)) continue;
        }
        await reqToPromise(stores[STORES.FEE_PAYMENTS].put(fp));
        touchedFeeIds.add(fp.feeId);
      }
      for (const fid of touchedFeeIds) {
        const fee = await reqToPromise(stores[STORES.FEES].get(fid));
        if (fee) {
          const feePays = await reqToPromise(stores[STORES.FEE_PAYMENTS].index('feeId').getAll(fid));
          const totalPaid = roundMoney(
            feePays.filter((p) => p.projectId === fee.projectId).reduce((s, p) => s + Number(p.amount || 0), 0)
          );
          const synced = computeSyncedFeeStatus(fee.amount, totalPaid);
          fee.paidAmount = synced.paidAmount;
          fee.remainingBalance = synced.remainingBalance;
          fee.paymentStatus = synced.paymentStatus;
          await reqToPromise(stores[STORES.FEES].put(fee));
        }
      }
      for (const s of rec.suppliers || []) await reqToPromise(stores[STORES.SUPPLIERS].put(s));
      for (const sb of rec.supplier_bills || []) await reqToPromise(stores[STORES.SUPPLIER_BILLS].put(sb));
      for (const sp of rec.supplier_payments || []) {
        if (sp.idempotencyKey) {
          const dupes = await reqToPromise(stores[STORES.SUPPLIER_PAYMENTS].index('idempotencyKey').getAll(sp.idempotencyKey));
          if (dupes.some((d) => d.id !== sp.id)) continue;
        }
        await reqToPromise(stores[STORES.SUPPLIER_PAYMENTS].put(sp));
      }
      for (const rem of rec.reminders || []) await reqToPromise(stores[STORES.REMINDERS].put(rem));

      for (const att of rec.attachments || []) {
        await reqToPromise(stores[STORES.ATTACHMENTS].put(att));
        if (entry.entityType === 'attachment' && att.linkedEntityId && att.linkedEntityType) {
          const map = {
            material: STORES.MATERIALS,
            payment: STORES.PAYMENTS,
            expense: STORES.EXPENSES,
            fee: STORES.FEES,
            project: STORES.PROJECTS,
            supplier_bill: STORES.SUPPLIER_BILLS,
          };
          const targetStore = map[att.linkedEntityType];
          if (targetStore) {
            const parent = await reqToPromise(stores[targetStore].get(att.linkedEntityId));
            if (parent) {
              if (att.linkedEntityType === 'project') parent.coverAttachmentId = att.id;
              else if (att.linkedEntityType === 'fee') {
                parent.attachmentIds = Array.from(new Set([...(parent.attachmentIds || []), att.id]));
                if (!parent.attachmentId) parent.attachmentId = att.id;
              } else parent.attachmentId = att.id;
              await reqToPromise(stores[targetStore].put(parent));
            }
          }
        }
      }

      await reqToPromise(stores[STORES.TRASH].delete(trashId));
      return entry;
    });

    if (restoredEntry) {
      await AuditLogRepo.log({
        action: 'restore',
        entityType: restoredEntry.entityType,
        entityId: restoredEntry.id,
        projectId: restoredEntry.projectId,
        title: restoredEntry.title,
      });
    }
    return restoredEntry;
  },

  async permanentlyDelete(trashId) {
    return deleteRecord(STORES.TRASH, trashId);
  },

  async emptyTrash() {
    return runTx(STORES.TRASH, 'readwrite', async (stores) => {
      await reqToPromise(stores[STORES.TRASH].clear());
    });
  },
};

export async function loadAllDatabaseData() {
  const [
    projects,
    materials,
    labour,
    payments,
    expenses,
    fees,
    fee_payments,
    attachments,
    backups,
    settings,
    trash,
    suppliers,
    supplier_bills,
    supplier_payments,
    audit_log,
    reminders,
  ] = await Promise.all([
    ProjectsRepo.list(),
    MaterialsRepo.list(),
    LabourRepo.list(),
    PaymentsRepo.list(),
    ExpensesRepo.list(),
    FeesRepo.list(),
    FeePaymentsRepo.list(),
    AttachmentsRepo.list(),
    BackupsRepo.list(),
    SettingsRepo.getAll(),
    TrashRepo.list(),
    SuppliersRepo.list(),
    SupplierBillsRepo.list(),
    SupplierPaymentsRepo.list(),
    AuditLogRepo.list(500),
    RemindersRepo.list(),
  ]);
  return {
    projects,
    materials,
    labour,
    payments,
    expenses,
    fees,
    fee_payments,
    attachments,
    backups,
    settings,
    trash,
    suppliers,
    supplier_bills,
    supplier_payments,
    audit_log,
    reminders,
  };
}
