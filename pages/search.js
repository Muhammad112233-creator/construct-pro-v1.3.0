/* ==========================================================================
   CONSTRUCT PRO — Global Advanced Search & Multi-Facet Filter Console
   ========================================================================== */

import { icon } from '../components/icons.js';
import { escapeHtml, formatDate, formatPKR } from '../utils/formatters.js';
import { openLightbox } from '../components/file-preview.js';
import { printStructuredSheet } from '../reports/print-view.js';

export function renderGlobalSearch(container, ctx) {
  const { state, t, navigate, refresh } = ctx;
  let query = '';
  let typeFilter = 'all';
  let projectFilter = 'all';
  let fromDate = '';
  let toDate = '';

  const projMap = new Map((state.projects || []).map((p) => [p.id, p]));
  const workerMap = new Map((state.labour || []).map((w) => [w.id, w]));
  const supMap = new Map((state.suppliers || []).map((s) => [s.id, s]));

  const collectResults = () => {
    const q = query.trim().toLowerCase();
    const out = [];
    const inDateRange = (d) => {
      if (!d) return !fromDate && !toDate;
      if (fromDate && d < fromDate) return false;
      if (toDate && d > toDate) return false;
      return true;
    };
    const matchesQ = (hay) => !q || String(hay || '').toLowerCase().includes(q);

    // 1. Projects
    if (typeFilter === 'all' || typeFilter === 'project') {
      for (const p of state.projects || []) {
        if (projectFilter !== 'all' && p.id !== projectFilter) continue;
        if (!inDateRange(p.startDate)) continue;
        const hay = `${p.refNo || ''} ${p.houseNumber} ${p.name} ${p.clientName} ${p.clientPhone} ${p.location} ${p.phaseBlock} ${JSON.stringify(p.customFields || [])}`;
        if (matchesQ(hay)) {
          out.push({
            type: 'project',
            badge: 'Project',
            badgeCls: 'badge-blue',
            refNo: p.refNo || p.houseNumber,
            date: p.startDate,
            title: `${p.houseNumber} — ${p.name}`,
            subtitle: `Client: ${p.clientName} · ${p.location || '—'} · Status: ${p.status}`,
            amount: p.estimatedBudget,
            navRoute: 'project-detail',
            navParams: { id: p.id },
          });
        }
      }
    }

    // 2. Materials
    if (typeFilter === 'all' || typeFilter === 'material') {
      for (const m of state.materials || []) {
        if (projectFilter !== 'all' && m.projectId !== projectFilter) continue;
        if (!inDateRange(m.purchaseDate)) continue;
        const p = projMap.get(m.projectId);
        const hay = `${m.refNo || ''} ${m.billNumber || ''} ${m.name} ${m.category} ${m.supplier} ${p?.houseNumber || ''} ${p?.clientName || ''} ${JSON.stringify(m.customFields || [])}`;
        if (matchesQ(hay)) {
          out.push({
            type: 'material',
            badge: 'Material',
            badgeCls: 'badge-warning',
            refNo: m.refNo || m.billNumber || '—',
            date: m.purchaseDate,
            title: `${m.name} (${m.quantity} ${m.unit})`,
            subtitle: `${p ? p.houseNumber : '—'} · Supplier: ${m.supplier || '—'} · ${m.paymentStatus}`,
            amount: m.totalPrice,
            navRoute: 'materials',
            navParams: { projectId: m.projectId },
          });
        }
      }
    }

    // 3. Workers
    if (typeFilter === 'all' || typeFilter === 'worker') {
      for (const w of state.labour || []) {
        if (projectFilter !== 'all' && w.projectId !== projectFilter) continue;
        const p = projMap.get(w.projectId);
        const hay = `${w.refNo || ''} ${w.name} ${w.designation} ${w.phone} ${p?.houseNumber || ''} ${JSON.stringify(w.customFields || [])}`;
        if (matchesQ(hay)) {
          out.push({
            type: 'worker',
            badge: 'Worker',
            badgeCls: 'badge-success',
            refNo: w.refNo || '—',
            date: (w.createdAt || '').slice(0, 10),
            title: `${w.name} (${w.designation})`,
            subtitle: `${p ? p.houseNumber : '—'} · ${w.wageType} · ${w.phone || '—'}`,
            amount: null,
            navRoute: 'labour',
            navParams: { projectId: w.projectId },
          });
        }
      }
    }

    // 4. Labour Payments
    if (typeFilter === 'all' || typeFilter === 'payment') {
      for (const pay of state.payments || []) {
        if (projectFilter !== 'all' && pay.projectId !== projectFilter) continue;
        if (!inDateRange(pay.paymentDate)) continue;
        const p = projMap.get(pay.projectId);
        const w = workerMap.get(pay.workerId);
        const hay = `${pay.refNo || ''} ${w?.name || ''} ${pay.paymentType} ${pay.paymentMethod || ''} ${pay.description} ${p?.houseNumber || ''}`;
        if (matchesQ(hay)) {
          out.push({
            type: 'payment',
            badge: 'Worker Pay',
            badgeCls: 'badge-success',
            refNo: pay.refNo || '—',
            date: pay.paymentDate,
            title: `${w?.name || 'Worker'} — ${pay.paymentType}`,
            subtitle: `${p ? p.houseNumber : '—'} · ${pay.description || pay.paymentMethod || ''}`,
            amount: pay.amount,
            navRoute: 'labour',
            navParams: { projectId: pay.projectId },
          });
        }
      }
    }

    // 5. Expenses
    if (typeFilter === 'all' || typeFilter === 'expense') {
      for (const e of state.expenses || []) {
        if (projectFilter !== 'all' && e.projectId !== projectFilter) continue;
        if (!inDateRange(e.date)) continue;
        const p = projMap.get(e.projectId);
        const hay = `${e.refNo || ''} ${e.category} ${e.description} ${e.notes} ${p?.houseNumber || ''} ${JSON.stringify(e.customFields || [])}`;
        if (matchesQ(hay)) {
          out.push({
            type: 'expense',
            badge: 'Expense',
            badgeCls: 'badge-danger',
            refNo: e.refNo || '—',
            date: e.date,
            title: e.description,
            subtitle: `${p ? p.houseNumber : '—'} · ${e.category}`,
            amount: e.amount,
            navRoute: 'expenses',
            navParams: { projectId: e.projectId },
          });
        }
      }
    }

    // 5b. Fees, Approvals & Documentation Expenses
    if (typeFilter === 'all' || typeFilter === 'fee') {
      for (const f of state.fees || []) {
        if (projectFilter !== 'all' && f.projectId !== projectFilter) continue;
        if (!inDateRange(f.paymentDate)) continue;
        const p = projMap.get(f.projectId);
        const authDisplay = f.authority === 'other' && f.customAuthorityName ? f.customAuthorityName : f.authority;
        const hay = `${f.refNo || ''} ${f.challanNumber || ''} ${f.category} ${authDisplay} ${f.paidTo || ''} ${f.description} ${f.notes} ${p?.houseNumber || ''} ${JSON.stringify(f.customFields || [])}`;
        if (matchesQ(hay)) {
          out.push({
            type: 'fee',
            badge: 'Fee / Doc',
            badgeCls: 'badge-teal',
            refNo: f.refNo || f.challanNumber || '—',
            date: f.paymentDate,
            title: f.description,
            subtitle: `${p ? p.houseNumber : '—'} · ${authDisplay} · ${f.paymentStatus}`,
            amount: f.amount,
            navRoute: 'fees',
            navParams: { projectId: f.projectId },
          });
        }
      }
    }

    // 6. Suppliers & Bills & Payouts
    if (typeFilter === 'all' || typeFilter === 'supplier') {
      for (const s of state.suppliers || []) {
        if (projectFilter !== 'all') continue;
        const hay = `${s.refNo || ''} ${s.name} ${s.tradeCategory} ${s.contactPerson} ${s.phone}`;
        if (matchesQ(hay)) {
          out.push({
            type: 'supplier',
            badge: s.type === 'contractor' ? 'Contractor' : 'Supplier',
            badgeCls: 'badge-blue',
            refNo: s.refNo || '—',
            date: (s.createdAt || '').slice(0, 10),
            title: s.name,
            subtitle: `${s.tradeCategory || 'General'} · ${s.phone || ''}`,
            amount: null,
            navRoute: 'suppliers',
          });
        }
      }
      for (const b of state.supplier_bills || []) {
        if (projectFilter !== 'all' && b.projectId !== projectFilter) continue;
        if (!inDateRange(b.date)) continue;
        const sup = supMap.get(b.supplierId);
        const hay = `${b.refNo || ''} ${b.billNumber || ''} ${b.title} ${sup?.name || ''}`;
        if (matchesQ(hay)) {
          out.push({
            type: 'supplier_bill',
            badge: 'Vendor Bill',
            badgeCls: 'badge-warning',
            refNo: b.refNo || b.billNumber || '—',
            date: b.date,
            title: b.title,
            subtitle: `${sup?.name || 'Supplier'} · ${b.paymentStatus}`,
            amount: b.totalAmount,
            navRoute: 'suppliers',
          });
        }
      }
    }

    // 7. Receipts & Photos
    if (typeFilter === 'all' || typeFilter === 'attachment') {
      for (const a of state.attachments || []) {
        if (projectFilter !== 'all' && a.projectId !== projectFilter) continue;
        const attDate = (a.createdAt || '').slice(0, 10);
        if (!inDateRange(attDate)) continue;
        const p = projMap.get(a.projectId);
        const hay = `${a.refNo || ''} ${a.fileName} ${a.caption} ${a.type} ${p?.houseNumber || ''}`;
        if (matchesQ(hay)) {
          out.push({
            type: 'attachment',
            badge: 'Receipt/Photo',
            badgeCls: 'badge-neutral',
            refNo: a.refNo || '—',
            date: attDate,
            title: a.caption || a.fileName,
            subtitle: `${p ? p.houseNumber : 'Site'} · ${a.type}`,
            amount: null,
            attachmentId: a.id,
          });
        }
      }
    }

    out.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    return out;
  };

  const render = () => {
    const results = collectResults();

    container.innerHTML = `
      <div class="section-stack page-enter">
        <div class="page-header">
          <div>
            <h1 class="page-header-title">${escapeHtml(t('globalSearch'))}</h1>
            <p class="page-header-desc">${escapeHtml(t('globalSearchDesc'))}</p>
          </div>
          <div class="page-header-actions">
            <button type="button" class="btn btn-secondary" id="gs-print-btn">${icon('printer', 15)} ${escapeHtml(t('printDocument'))}</button>
          </div>
        </div>

        <div class="toolbar">
          <div class="toolbar-group">
            <div class="search-box" style="max-width:420px;">
              ${icon('search', 16)}
              <input type="search" id="gs-query" class="form-control" placeholder="Search House #, Ref #, Client, Supplier, Worker, Receipt #..." value="${escapeHtml(query)}" />
            </div>
            <select id="gs-type" class="form-control filter-select">
              <option value="all">All Record Types</option>
              <option value="project" ${typeFilter === 'project' ? 'selected' : ''}>Projects</option>
              <option value="material" ${typeFilter === 'material' ? 'selected' : ''}>Materials</option>
              <option value="worker" ${typeFilter === 'worker' ? 'selected' : ''}>Workers</option>
              <option value="payment" ${typeFilter === 'payment' ? 'selected' : ''}>Worker Payments</option>
              <option value="expense" ${typeFilter === 'expense' ? 'selected' : ''}>Daily Expenses</option>
              <option value="fee" ${typeFilter === 'fee' ? 'selected' : ''}>Fees &amp; Documentation</option>
              <option value="supplier" ${typeFilter === 'supplier' ? 'selected' : ''}>Suppliers &amp; Bills</option>
              <option value="attachment" ${typeFilter === 'attachment' ? 'selected' : ''}>Receipts &amp; Photos</option>
            </select>
            <select id="gs-proj" class="form-control filter-select">
              <option value="all">All Projects</option>
              ${(state.projects || []).map((p) => `<option value="${p.id}" ${projectFilter === p.id ? 'selected' : ''}>${escapeHtml(p.houseNumber)} — ${escapeHtml(p.name)}</option>`).join('')}
            </select>
            <input type="date" id="gs-from" class="form-control" style="max-width:150px;" value="${escapeHtml(fromDate)}" title="From Date" />
            <input type="date" id="gs-to" class="form-control" style="max-width:150px;" value="${escapeHtml(toDate)}" title="To Date" />
          </div>
        </div>

        <div class="fs-xs text-muted">Showing <strong>${results.length}</strong> matching record(s)</div>

        <div class="table-container">
          ${
            results.length === 0
              ? `<div class="empty-state" style="padding:36px;">
                  <div class="empty-state-icon">${icon('search', 28)}</div>
                  <h3 class="empty-state-title">No matching records</h3>
                  <p class="empty-state-desc">Try another reference number, house number, supplier name, receipt number, or clear the date range filter.</p>
                </div>`
              : `<table class="data-table">
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Ref #</th>
                      <th>Type</th>
                      <th>Record Title &amp; Details</th>
                      <th class="num">Amount</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${results
                      .slice(0, 200)
                      .map(
                        (r, idx) => `
                      <tr>
                        <td>${r.date ? formatDate(r.date) : '—'}</td>
                        <td><span class="badge badge-neutral">${escapeHtml(r.refNo || '—')}</span></td>
                        <td><span class="badge ${r.badgeCls}">${escapeHtml(r.badge)}</span></td>
                        <td>
                          <div class="fw-700">${escapeHtml(r.title)}</div>
                          <div class="fs-xs text-muted">${escapeHtml(r.subtitle)}</div>
                        </td>
                        <td class="num fw-700">${r.amount !== null && r.amount !== undefined ? formatPKR(r.amount) : '—'}</td>
                        <td>
                          <button type="button" class="btn btn-secondary btn-sm gs-open-btn" data-idx="${idx}">Open</button>
                        </td>
                      </tr>
                    `
                      )
                      .join('')}
                  </tbody>
                </table>`
          }
        </div>
      </div>
    `;

    container.querySelector('#gs-query')?.addEventListener('input', (e) => {
      query = e.target.value;
      render();
      const inp = container.querySelector('#gs-query');
      if (inp) {
        inp.focus();
        inp.setSelectionRange(query.length, query.length);
      }
    });
    container.querySelector('#gs-type')?.addEventListener('change', (e) => {
      typeFilter = e.target.value;
      render();
    });
    container.querySelector('#gs-proj')?.addEventListener('change', (e) => {
      projectFilter = e.target.value;
      render();
    });
    container.querySelector('#gs-from')?.addEventListener('change', (e) => {
      fromDate = e.target.value;
      render();
    });
    container.querySelector('#gs-to')?.addEventListener('change', (e) => {
      toDate = e.target.value;
      render();
    });

    container.querySelector('#gs-print-btn')?.addEventListener('click', () => {
      printStructuredSheet({
        title: 'Search Results Summary',
        subtitle: `Query: "${query || 'All'}" (${results.length} matches)`,
        tableHeaders: ['Date', 'Ref #', 'Type', 'Title', 'Details', 'Amount'],
        tableRows: results.slice(0, 150).map((r) => [
          r.date ? formatDate(r.date) : '—',
          r.refNo || '—',
          r.badge,
          r.title,
          r.subtitle,
          r.amount !== null && r.amount !== undefined ? formatPKR(r.amount) : '—',
        ]),
      });
    });

    container.querySelectorAll('.gs-open-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const item = results[Number(btn.dataset.idx)];
        if (!item) return;
        if (item.attachmentId) {
          const att = (state.attachments || []).find((a) => a.id === item.attachmentId);
          if (att) openLightbox(att);
        } else if (item.navRoute) {
          navigate(item.navRoute, item.navParams || {});
        }
      });
    });
  };

  render();
}
