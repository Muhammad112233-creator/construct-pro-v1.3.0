/* ==========================================================================
   CONSTRUCT PRO — Validated Excel (.xlsx) & CSV Data Import Engine
   ========================================================================== */

import {
  ProjectsRepo,
  MaterialsRepo,
  LabourRepo,
  ExpensesRepo,
  FeesRepo,
  SuppliersRepo,
  AuditLogRepo,
} from '../database/repositories.js';
import {
  validateProject,
  validateMaterial,
  validateWorker,
  validateExpense,
  validateFee,
  validateSupplier,
  findPotentialDuplicates,
} from './validators.js';
import { todayISO } from './formatters.js';

export function parseCsvText(text) {
  const clean = String(text || '').replace(/^\uFEFF/, '');
  const rows = [];
  let row = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i];
    const next = clean[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(cell.trim());
      rows.push(row);
      row = [];
      cell = '';
      i += 1;
    } else if (ch === '\n' || ch === '\r') {
      row.push(cell.trim());
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell.trim());
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => String(c || '').trim() !== ''));
}

function normKey(h) {
  return String(h || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '');
}

function cellToString(val) {
  if (val === null || val === undefined) return '';
  if (val instanceof Date) return val.toISOString().slice(0, 10);
  if (typeof val === 'object') {
    if ('result' in val && val.result !== undefined) return String(val.result);
    if ('text' in val && val.text !== undefined) return String(val.text);
    if (Array.isArray(val.richText)) return val.richText.map((r) => r.text).join('');
  }
  return String(val).trim();
}

function normalizeDateInput(val) {
  const s = cellToString(val);
  if (!s) return todayISO();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const parsed = new Date(s);
  if (!Number.isNaN(parsed.getTime())) {
    const y = parsed.getFullYear();
    const m = String(parsed.getMonth() + 1).padStart(2, '0');
    const d = String(parsed.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  return s;
}

function parseNumber(val, fallback = 0) {
  if (typeof val === 'number') return Number.isFinite(val) ? val : fallback;
  const cleaned = cellToString(val).replace(/Rs\.?|PKR|,/gi, '').trim();
  if (!cleaned) return fallback;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : fallback;
}

export async function parseImportFile(file, { targetType = 'materials', defaultProjectId = '', state = {} } = {}) {
  if (!file) throw new Error('Please choose a .csv or .xlsx file.');
  const ext = (file.name.split('.').pop() || '').toLowerCase();
  let gridRows = [];

  if (ext === 'csv') {
    const text = await file.text();
    gridRows = parseCsvText(text);
  } else if (ext === 'xlsx') {
    const ExcelJS = window.ExcelJS;
    if (!ExcelJS) throw new Error('ExcelJS offline library is not loaded.');
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(await file.arrayBuffer());

    const sheetGuessOrder = {
      projects: ['Projects', 'Project Info Form'],
      materials: ['Materials', 'Material Purchase Form'],
      labour: ['Labour', 'Workers', 'Labour Payment Form'],
      expenses: ['Expenses', 'Daily Expense Form'],
      fees: ['Fees & Documentation', 'Fees & Approvals', 'Fees', 'Fees & Approvals Form'],
      suppliers: ['Suppliers', 'Contractors'],
    }[targetType] || [];

    let ws = null;
    for (const sName of sheetGuessOrder) {
      ws = wb.getWorksheet(sName);
      if (ws) break;
    }
    if (!ws) ws = wb.worksheets[0];
    if (!ws) throw new Error('Workbook contains no worksheets.');

    ws.eachRow({ includeEmpty: false }, (row) => {
      const vals = [];
      for (let c = 1; c <= row.cellCount; c += 1) {
        vals.push(cellToString(row.getCell(c).value));
      }
      if (vals.some((v) => v !== '')) gridRows.push(vals);
    });
  } else {
    throw new Error('Unsupported file type. Please upload .xlsx or .csv.');
  }

  if (gridRows.length < 2) {
    throw new Error('File must include a header row and at least one data row.');
  }

  // Locate actual table header row (skipping banner rows like CONSTRUCT PRO title rows)
  let headerIdx = 0;
  const knownHeaders = new Set([
    'housenumber', 'houseplot', 'projectname', 'name', 'materialname', 'purchasedate',
    'date', 'description', 'amount', 'amountpkr', 'workername', 'designation', 'supplier', 'clientname',
  ]);
  for (let i = 0; i < Math.min(8, gridRows.length - 1); i += 1) {
    const keys = gridRows[i].map(normKey);
    if (keys.some((k) => knownHeaders.has(k))) {
      headerIdx = i;
      break;
    }
  }

  const headers = gridRows[headerIdx].map(normKey);
  const rawRows = gridRows.slice(headerIdx + 1);

  const projByHouse = new Map(
    (state.projects || []).map((p) => [String(p.houseNumber || '').trim().toLowerCase(), p.id])
  );
  const supByName = new Map(
    (state.suppliers || []).map((s) => [String(s.name || '').trim().toLowerCase(), s.id])
  );

  const pick = (obj, candidates, fallback = '') => {
    for (const c of candidates) {
      if (obj[c] !== undefined && obj[c] !== '') return obj[c];
    }
    return fallback;
  };

  const resolveProjectId = (obj) => {
    const pCol = pick(obj, ['project', 'housenumber', 'houseplot', 'house', 'projectid']);
    if (pCol) {
      const token = pCol.split('—')[0].split('-')[0].trim().toLowerCase();
      if (projByHouse.has(pCol.toLowerCase())) return projByHouse.get(pCol.toLowerCase());
      if (projByHouse.has(token)) return projByHouse.get(token);
      const found = (state.projects || []).find(
        (p) => p.id === pCol || `${p.houseNumber} - ${p.name}`.toLowerCase() === pCol.toLowerCase()
      );
      if (found) return found.id;
    }
    return defaultProjectId || state.projects?.[0]?.id || '';
  };

  const parsedEntries = [];
  rawRows.forEach((cells, idx) => {
    const firstUpper = String(cells[0] || '').trim().toUpperCase();
    if (firstUpper.startsWith('TOTAL') || firstUpper.startsWith('PORTFOLIO TOTAL') || firstUpper.startsWith('GRAND TOTAL')) {
      return;
    }

    const rowObj = {};
    headers.forEach((h, i) => {
      if (h) rowObj[h] = cells[i] ?? '';
    });

    let payload = null;
    let validation = { valid: false, errors: ['Unknown target type'] };
    let dupes = [];
    let summary = '';

    if (targetType === 'materials') {
      const supName = pick(rowObj, ['supplier', 'suppliername', 'vendor']);
      payload = {
        projectId: resolveProjectId(rowObj),
        name: pick(rowObj, ['materialname', 'material', 'name', 'titlematerialworker', 'item']),
        category: pick(rowObj, ['category', 'materialcategory'], 'other').toLowerCase().replace(/[^a-z_]/g, '') || 'other',
        quantity: parseNumber(pick(rowObj, ['qty', 'quantity'], '1'), 1),
        unit: pick(rowObj, ['unit'], 'units') || 'units',
        unitPrice: parseNumber(pick(rowObj, ['unitpricepkr', 'unitprice', 'rate', 'price'], '0'), 0),
        purchaseDate: normalizeDateInput(pick(rowObj, ['purchasedate', 'date'])),
        supplier: supName,
        supplierId: supByName.get(supName.toLowerCase()) || null,
        paymentStatus: ['paid', 'partial', 'unpaid'].includes(pick(rowObj, ['status', 'paymentstatus']).toLowerCase())
          ? pick(rowObj, ['status', 'paymentstatus']).toLowerCase()
          : 'paid',
        paidAmount: parseNumber(pick(rowObj, ['amountpaidpkr', 'paidamount'], '0'), 0),
        billNumber: pick(rowObj, ['billnumber', 'invoiceno', 'receiptref']),
        notes: pick(rowObj, ['notes', 'description']),
      };
      validation = validateMaterial(payload);
      if (validation.valid) dupes = findPotentialDuplicates('material', payload, state);
      summary = `${payload.name} · ${payload.quantity} ${payload.unit} @ Rs. ${payload.unitPrice}`;
    } else if (targetType === 'expenses') {
      payload = {
        projectId: resolveProjectId(rowObj),
        date: normalizeDateInput(pick(rowObj, ['date', 'expensedate'])),
        category: pick(rowObj, ['category'], 'miscellaneous').toLowerCase().replace(/[^a-z_]/g, '') || 'miscellaneous',
        description: pick(rowObj, ['description', 'title', 'details']),
        amount: parseNumber(pick(rowObj, ['amountpkr', 'amount', 'total']), 0),
        paymentMethod: pick(rowObj, ['method', 'paymentmethod'], 'cash').toLowerCase().replace(/\s+/g, '_') || 'cash',
        notes: pick(rowObj, ['notes']),
      };
      validation = validateExpense(payload);
      if (validation.valid) dupes = findPotentialDuplicates('expense', payload, state);
      summary = `${payload.description} · Rs. ${payload.amount}`;
    } else if (targetType === 'fees') {
      const statusRaw = pick(rowObj, ['status', 'paymentstatus'], 'paid').toLowerCase();
      const normalizedStatus = ['paid', 'partial', 'partiallypaid'].includes(statusRaw.replace(/\s+/g, ''))
        ? (statusRaw.includes('partial') ? 'partial' : 'paid')
        : 'pending';
      const depRaw = pick(rowObj, ['deposittype', 'refundable'], 'non_refundable').toLowerCase();
      const depositType = depRaw.includes('refunded') ? 'refunded' : (depRaw.includes('refund') || depRaw === 'yes' || depRaw === 'true') ? 'refundable' : 'non_refundable';
      const amt = parseNumber(pick(rowObj, ['amountpkr', 'amount', 'feeamount', 'total']), 0);
      const paidRaw = parseNumber(pick(rowObj, ['paidamountpkr', 'paidamount', 'paid'], ''), 0);
      payload = {
        projectId: resolveProjectId(rowObj),
        category: pick(rowObj, ['category', 'feecategory'], 'other_custom').toLowerCase().replace(/[^a-z_]/g, '') || 'other_custom',
        authority: pick(rowObj, ['authority', 'department', 'authoritydepartment'], 'other').toLowerCase().replace(/[^a-z_]/g, '') || 'other',
        customAuthorityName: pick(rowObj, ['customauthority', 'customauthorityname']),
        description: pick(rowObj, ['description', 'purpose', 'title']),
        challanNumber: pick(rowObj, ['challannumber', 'challanno', 'receiptnumber', 'receiptno', 'challan']),
        amount: amt,
        paidAmount: normalizedStatus === 'paid' ? amt : normalizedStatus === 'partial' ? paidRaw : 0,
        paymentStatus: normalizedStatus,
        paymentDate: normalizeDateInput(pick(rowObj, ['paymentdate', 'date'])),
        paymentMethod: pick(rowObj, ['paymentmethod', 'method'], 'cash').toLowerCase().replace(/\s+/g, '_') || 'cash',
        paidTo: pick(rowObj, ['paidto', 'departmentname', 'office']),
        depositType,
        notes: pick(rowObj, ['notes', 'additionalnotes']),
      };
      validation = validateFee(payload);
      if (validation.valid) dupes = findPotentialDuplicates('fee', payload, state);
      summary = `${payload.description} · Rs. ${payload.amount}`;
    } else if (targetType === 'projects') {
      payload = {
        houseNumber: pick(rowObj, ['houseplot', 'housenumber', 'house']),
        name: pick(rowObj, ['projectname', 'name', 'title']),
        clientName: pick(rowObj, ['clientname', 'client']),
        clientPhone: pick(rowObj, ['clientphone', 'phone', 'contact']),
        location: pick(rowObj, ['location', 'city']),
        phaseBlock: pick(rowObj, ['phaseblock', 'phase']),
        status: pick(rowObj, ['status'], 'active').toLowerCase() || 'active',
        startDate: normalizeDateInput(pick(rowObj, ['startdate'])),
        estimatedBudget: parseNumber(pick(rowObj, ['estimatedbudgetpkr', 'estimatedbudget', 'budget']), 0),
        notes: pick(rowObj, ['notes', 'description']),
      };
      validation = validateProject(payload);
      const existsHouse = (state.projects || []).find(
        (p) => String(p.houseNumber).trim().toLowerCase() === String(payload.houseNumber).trim().toLowerCase()
      );
      if (existsHouse) {
        dupes.push({ id: existsHouse.id, label: `${existsHouse.houseNumber} — ${existsHouse.name}` });
      }
      summary = `${payload.houseNumber} — ${payload.name} (${payload.clientName})`;
    } else if (targetType === 'labour') {
      payload = {
        projectId: resolveProjectId(rowObj),
        name: pick(rowObj, ['workername', 'name', 'worker']),
        designation: pick(rowObj, ['designation', 'role', 'trade'], 'Labourer'),
        phone: pick(rowObj, ['phone', 'contact']),
        wageType: ['daily', 'monthly', 'contract'].includes(pick(rowObj, ['wagebasis', 'wagetype']).toLowerCase())
          ? pick(rowObj, ['wagebasis', 'wagetype']).toLowerCase()
          : 'daily',
        dailyWage: parseNumber(pick(rowObj, ['dailywage', 'rate', 'wage'], '2000'), 2000),
        monthlyWage: parseNumber(pick(rowObj, ['monthlywage'], '0'), 0),
        contractAmount: parseNumber(pick(rowObj, ['contractamount'], '0'), 0),
        workingDays: parseNumber(pick(rowObj, ['workingdays', 'days'], '0'), 0),
        notes: pick(rowObj, ['notes']),
      };
      validation = validateWorker(payload);
      const existingW = (state.labour || []).find(
        (w) => w.projectId === payload.projectId && w.name.toLowerCase() === payload.name.toLowerCase()
      );
      if (existingW) dupes.push({ id: existingW.id, label: `${existingW.name} (${existingW.designation})` });
      summary = `${payload.name} (${payload.designation})`;
    } else if (targetType === 'suppliers') {
      const rawType = pick(rowObj, ['type'], 'supplier').toLowerCase();
      payload = {
        type: rawType === 'contractor' ? 'contractor' : 'supplier',
        name: pick(rowObj, ['name', 'suppliername', 'contractorname']),
        tradeCategory: pick(rowObj, ['tradecategory', 'category', 'trade']),
        contactPerson: pick(rowObj, ['contactperson', 'contact']),
        phone: pick(rowObj, ['phone', 'mobile']),
        address: pick(rowObj, ['address', 'location']),
        notes: pick(rowObj, ['notes']),
      };
      validation = validateSupplier(payload);
      const existingSup = (state.suppliers || []).find((s) => s.name.toLowerCase() === payload.name.toLowerCase());
      if (existingSup) dupes.push({ id: existingSup.id, label: existingSup.name });
      summary = `${payload.name} (${payload.type})`;
    }

    const status = !validation.valid ? 'invalid' : dupes.length > 0 ? 'duplicate' : 'ready';
    parsedEntries.push({
      rowNumber: headerIdx + 2 + idx,
      status,
      errors: validation.errors,
      duplicates: dupes,
      summary,
      payload,
    });
  });

  return {
    fileName: file.name,
    targetType,
    totalRows: parsedEntries.length,
    readyCount: parsedEntries.filter((r) => r.status === 'ready').length,
    duplicateCount: parsedEntries.filter((r) => r.status === 'duplicate').length,
    invalidCount: parsedEntries.filter((r) => r.status === 'invalid').length,
    rows: parsedEntries,
  };
}

export async function applyDataImport(inspection, { includeDuplicates = false } = {}) {
  let imported = 0;
  let skipped = 0;

  for (const row of inspection.rows) {
    if (row.status === 'invalid') {
      skipped += 1;
      continue;
    }
    if (row.status === 'duplicate' && !includeDuplicates) {
      skipped += 1;
      continue;
    }
    if (inspection.targetType === 'materials') await MaterialsRepo.save(row.payload, { skipAudit: true });
    else if (inspection.targetType === 'expenses') await ExpensesRepo.save(row.payload, { skipAudit: true });
    else if (inspection.targetType === 'fees') await FeesRepo.save(row.payload, { skipAudit: true });
    else if (inspection.targetType === 'projects') await ProjectsRepo.save(row.payload, { skipAudit: true });
    else if (inspection.targetType === 'labour') await LabourRepo.save(row.payload, { skipAudit: true });
    else if (inspection.targetType === 'suppliers') await SuppliersRepo.save(row.payload, { skipAudit: true });
    imported += 1;
  }

  await AuditLogRepo.log({
    action: 'import',
    entityType: inspection.targetType,
    title: `Imported ${imported} ${inspection.targetType} row(s) from ${inspection.fileName}`,
  });

  return { imported, skipped };
}
