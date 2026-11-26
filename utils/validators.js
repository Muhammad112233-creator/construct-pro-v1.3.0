/* ==========================================================================
   CONSTRUCT PRO — Strict Input, Duplicate & Backup Validation
   ========================================================================== */

import { roundMoney } from './formatters.js';

export function validateProject(data) {
  const errors = [];
  if (!data.houseNumber || !String(data.houseNumber).trim()) {
    errors.push('House / Plot number is required.');
  }
  if (!data.name || !String(data.name).trim()) {
    errors.push('Project name is required.');
  }
  if (!data.clientName || !String(data.clientName).trim()) {
    errors.push('Client name is required.');
  }
  const budget = Number(data.estimatedBudget);
  if (!Number.isFinite(budget) || budget < 0) {
    errors.push('Estimated budget must be a valid non-negative amount.');
  }
  if (data.startDate && data.expectedCompletionDate && data.expectedCompletionDate < data.startDate) {
    errors.push('Expected completion date cannot be earlier than starting date.');
  }
  return { valid: errors.length === 0, errors };
}

export function validateMaterial(data) {
  const errors = [];
  if (!data.projectId) errors.push('Please select a project.');
  if (!data.name || !String(data.name).trim()) errors.push('Material name is required.');
  const qty = Number(data.quantity);
  const price = Number(data.unitPrice);
  if (!Number.isFinite(qty) || qty <= 0) errors.push('Quantity must be greater than 0.');
  if (!Number.isFinite(price) || price < 0) errors.push('Unit price cannot be negative.');
  if (!data.purchaseDate) errors.push('Purchase date is required.');
  const totalPrice = roundMoney(qty * price);
  if (data.paymentStatus === 'partial') {
    const paid = Number(data.paidAmount);
    if (!Number.isFinite(paid) || paid < 0 || paid > totalPrice) {
      errors.push('Partial paid amount must be between 0 and Total Price.');
    }
  }
  return { valid: errors.length === 0, errors, totalPrice };
}

export function validateWorker(data) {
  const errors = [];
  if (!data.projectId) errors.push('Please select a project.');
  if (!data.name || !String(data.name).trim()) errors.push('Worker name is required.');
  if (!data.designation || !String(data.designation).trim()) errors.push('Job designation is required.');
  const dailyWage = Number(data.dailyWage || 0);
  const monthlyWage = Number(data.monthlyWage || 0);
  const contractAmount = Number(data.contractAmount || 0);
  const workingDays = Number(data.workingDays || 0);
  if (dailyWage < 0 || monthlyWage < 0 || contractAmount < 0 || workingDays < 0) {
    errors.push('Wages and working days cannot be negative.');
  }
  return { valid: errors.length === 0, errors };
}

export function validatePayment(data) {
  const errors = [];
  if (!data.projectId) errors.push('Project is required.');
  if (!data.workerId) errors.push('Worker selection is required.');
  const amount = Number(data.amount);
  if (!Number.isFinite(amount) || amount <= 0) {
    errors.push('Payment amount must be greater than 0.');
  }
  if (!data.paymentDate) errors.push('Payment date is required.');
  return { valid: errors.length === 0, errors };
}

export function validateExpense(data) {
  const errors = [];
  if (!data.projectId) errors.push('Please select a project.');
  if (!data.date) errors.push('Expense date is required.');
  if (!data.category) errors.push('Expense category is required.');
  if (!data.description || !String(data.description).trim()) errors.push('Description is required.');
  const amount = Number(data.amount);
  if (!Number.isFinite(amount) || amount <= 0) errors.push('Amount must be greater than 0.');
  return { valid: errors.length === 0, errors };
}

export function validateFee(data) {
  const errors = [];
  if (!data.projectId) errors.push('Please select a construction project.');
  if (!data.category) errors.push('Please select a fee category.');
  if (!data.authority) errors.push('Please select an authority or department.');
  if (data.authority === 'other' && !String(data.customAuthorityName || '').trim()) {
    errors.push('Please enter the custom authority / department name.');
  }
  if (!data.description || !String(data.description).trim()) errors.push('Description / purpose is required.');
  const amount = Number(data.amount);
  if (!Number.isFinite(amount) || amount <= 0) errors.push('Fee amount must be greater than 0.');
  if (!data.paymentDate) errors.push('Payment date is required.');
  if (data.paymentStatus === 'partial') {
    const paid = Number(data.paidAmount);
    if (!Number.isFinite(paid) || paid < 0 || paid > amount) {
      errors.push('Partial paid amount must be between 0 and the total fee amount.');
    }
  }
  return { valid: errors.length === 0, errors };
}

export function validateFeePayment(data, maxRemaining = null) {
  const errors = [];
  if (!data.feeId) errors.push('Fee record is required.');
  if (!data.projectId) errors.push('Project is required.');
  if (!data.paymentDate) errors.push('Payment date is required.');
  const amt = Number(data.amount);
  if (!Number.isFinite(amt) || amt <= 0) errors.push('Payment amount must be greater than 0.');
  if (maxRemaining !== null && Number.isFinite(maxRemaining) && amt > roundMoney(maxRemaining) + 0.01) {
    errors.push(`Payment cannot exceed remaining balance (${maxRemaining}).`);
  }
  return { valid: errors.length === 0, errors };
}

export function validateSupplier(data) {
  const errors = [];
  if (!data.name || !String(data.name).trim()) {
    errors.push('Supplier or contractor name is required.');
  }
  if (!['supplier', 'contractor'].includes(data.type || 'supplier')) {
    errors.push('Type must be Supplier or Contractor.');
  }
  return { valid: errors.length === 0, errors };
}

export function validateSupplierBill(data) {
  const errors = [];
  if (!data.supplierId) errors.push('Please select a supplier or contractor.');
  if (!data.projectId) errors.push('Please select a project.');
  if (!data.title || !String(data.title).trim()) errors.push('Bill title / description is required.');
  if (!data.date) errors.push('Bill date is required.');
  const amt = Number(data.totalAmount);
  if (!Number.isFinite(amt) || amt <= 0) errors.push('Bill amount must be greater than 0.');
  return { valid: errors.length === 0, errors };
}

export function validateSupplierPayment(data) {
  const errors = [];
  if (!data.supplierId) errors.push('Supplier / contractor is required.');
  if (!data.paymentDate) errors.push('Payment date is required.');
  const amt = Number(data.amount);
  if (!Number.isFinite(amt) || amt <= 0) errors.push('Payment amount must be greater than 0.');
  return { valid: errors.length === 0, errors };
}

export function validateReminder(data) {
  const errors = [];
  if (!data.title || !String(data.title).trim()) errors.push('Reminder title is required.');
  if (!data.dueDate) errors.push('Due date is required.');
  return { valid: errors.length === 0, errors };
}

export function validatePin(pin) {
  return /^\d{4,6}$/.test(String(pin || '').trim());
}

export function validateBackupPayload(payload) {
  const errors = [];
  if (!payload || typeof payload !== 'object') {
    return { valid: false, errors: ['Invalid JSON object.'] };
  }
  if (payload.appName !== 'CONSTRUCT PRO') {
    errors.push('File is not a valid CONSTRUCT PRO backup.');
  }
  if (!payload.data || typeof payload.data !== 'object') {
    errors.push('Backup data payload is missing.');
  } else {
    const requiredArrays = ['projects', 'materials', 'labour', 'payments', 'expenses', 'attachments'];
    for (const key of requiredArrays) {
      if (!Array.isArray(payload.data[key])) {
        errors.push(`Invalid or missing "${key}" array in backup file.`);
      }
    }
  }
  return { valid: errors.length === 0, errors };
}

function normStr(val) {
  return String(val || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

/**
 * Req #9 — Duplicate Detection across bills, materials, payments, expenses & receipts.
 */
export function findPotentialDuplicates(kind, candidate, state = {}) {
  const matches = [];
  const skipId = candidate?.id || null;

  if (kind === 'material') {
    const cTotal = candidate.totalPrice != null
      ? roundMoney(candidate.totalPrice)
      : roundMoney(Number(candidate.quantity || 0) * Number(candidate.unitPrice || 0));
    const cName = normStr(candidate.name);
    for (const m of state.materials || []) {
      if (skipId && m.id === skipId) continue;
      const sameRef = candidate.refNo && m.refNo && normStr(candidate.refNo) === normStr(m.refNo);
      const sameBillNo = candidate.billNumber && m.billNumber && normStr(candidate.billNumber) === normStr(m.billNumber);
      const sameEntry =
        m.projectId === candidate.projectId &&
        m.purchaseDate === candidate.purchaseDate &&
        normStr(m.name) === cName &&
        Math.abs(roundMoney(m.totalPrice) - cTotal) < 0.01;
      if (sameRef || sameBillNo || sameEntry) {
        matches.push({ id: m.id, refNo: m.refNo, label: `${m.name} (${m.purchaseDate}) — Rs. ${m.totalPrice}` });
      }
    }
  } else if (kind === 'payment') {
    const cAmt = roundMoney(candidate.amount);
    for (const p of state.payments || []) {
      if (skipId && p.id === skipId) continue;
      if (
        p.workerId === candidate.workerId &&
        p.paymentDate === candidate.paymentDate &&
        Math.abs(roundMoney(p.amount) - cAmt) < 0.01
      ) {
        matches.push({ id: p.id, refNo: p.refNo, label: `${p.paymentType} (${p.paymentDate}) — Rs. ${p.amount}` });
      }
    }
  } else if (kind === 'expense') {
    const cAmt = roundMoney(candidate.amount);
    const cDesc = normStr(candidate.description);
    for (const e of state.expenses || []) {
      if (skipId && e.id === skipId) continue;
      if (
        e.projectId === candidate.projectId &&
        e.date === candidate.date &&
        Math.abs(roundMoney(e.amount) - cAmt) < 0.01 &&
        (e.category === candidate.category || normStr(e.description) === cDesc)
      ) {
        matches.push({ id: e.id, refNo: e.refNo, label: `${e.description} (${e.date}) — Rs. ${e.amount}` });
      }
    }
  } else if (kind === 'supplier_bill') {
    const cAmt = roundMoney(candidate.totalAmount);
    for (const b of state.supplier_bills || []) {
      if (skipId && b.id === skipId) continue;
      const sameInv = candidate.billNumber && b.billNumber && normStr(candidate.billNumber) === normStr(b.billNumber) && b.supplierId === candidate.supplierId;
      const sameEntry =
        b.supplierId === candidate.supplierId &&
        b.projectId === candidate.projectId &&
        b.date === candidate.date &&
        Math.abs(roundMoney(b.totalAmount) - cAmt) < 0.01;
      if (sameInv || sameEntry) {
        matches.push({ id: b.id, refNo: b.refNo, label: `${b.title} (${b.date}) — Rs. ${b.totalAmount}` });
      }
    }
  } else if (kind === 'supplier_payment') {
    const cAmt = roundMoney(candidate.amount);
    for (const sp of state.supplier_payments || []) {
      if (skipId && sp.id === skipId) continue;
      if (
        sp.supplierId === candidate.supplierId &&
        sp.paymentDate === candidate.paymentDate &&
        Math.abs(roundMoney(sp.amount) - cAmt) < 0.01
      ) {
        matches.push({ id: sp.id, refNo: sp.refNo, label: `Supplier payout (${sp.paymentDate}) — Rs. ${sp.amount}` });
      }
    }
  } else if (kind === 'fee') {
    const cAmt = roundMoney(candidate.amount);
    const cDesc = normStr(candidate.description);
    for (const f of state.fees || []) {
      if (skipId && f.id === skipId) continue;
      if (f.projectId !== candidate.projectId) continue; // Project-wise separation!
      const sameChallan = candidate.challanNumber && f.challanNumber && normStr(candidate.challanNumber) === normStr(f.challanNumber);
      const sameEntry =
        f.category === candidate.category &&
        f.paymentDate === candidate.paymentDate &&
        Math.abs(roundMoney(f.amount) - cAmt) < 0.01 &&
        (!cDesc || normStr(f.description) === cDesc);
      if (sameChallan || sameEntry) {
        matches.push({ id: f.id, refNo: f.refNo, label: `${f.description} (${f.challanNumber || f.paymentDate}) — Rs. ${f.amount}` });
      }
    }
  } else if (kind === 'fee_payment') {
    const cAmt = roundMoney(candidate.amount);
    for (const fp of state.fee_payments || []) {
      if (skipId && fp.id === skipId) continue;
      if (
        fp.feeId === candidate.feeId &&
        fp.projectId === candidate.projectId &&
        fp.paymentDate === candidate.paymentDate &&
        Math.abs(roundMoney(fp.amount) - cAmt) < 0.01
      ) {
        matches.push({ id: fp.id, refNo: fp.refNo, label: `Fee payment (${fp.paymentDate}) — Rs. ${fp.amount}` });
      }
    }
  } else if (kind === 'attachment') {
    for (const a of state.attachments || []) {
      if (skipId && a.id === skipId) continue;
      if (
        a.projectId === candidate.projectId &&
        normStr(a.fileName) === normStr(candidate.fileName) &&
        Number(a.originalSize || 0) > 0 &&
        Number(a.originalSize) === Number(candidate.originalSize)
      ) {
        matches.push({ id: a.id, refNo: a.refNo, label: `${a.fileName} (${a.type})` });
      }
    }
  }

  return matches;
}
