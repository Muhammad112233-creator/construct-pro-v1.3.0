/* ==========================================================================
   CONSTRUCT PRO — Notes & Reminders (Payments, Deliveries, Deadlines, Tasks)
   ========================================================================== */

import { icon } from '../components/icons.js';
import { openModal, confirmDialog } from '../components/modal.js';
import { showToast } from '../components/toast.js';
import { RemindersRepo, TrashRepo } from '../database/repositories.js';
import { validateReminder } from '../utils/validators.js';
import { escapeHtml, formatDate, todayISO } from '../utils/formatters.js';
import { computeReminderAlerts } from '../utils/finance.js';

export function renderReminders(container, ctx) {
  const { state, t, refresh } = ctx;
  let filterStatus = 'pending';
  let filterType = 'all';

  const projMap = new Map((state.projects || []).map((p) => [p.id, `${p.houseNumber} — ${p.name}`]));

  const render = () => {
    const today = todayISO();
    const alerts = computeReminderAlerts(state);
    const items = (state.reminders || []).filter((r) => {
      if (filterStatus === 'pending' && r.status === 'done') return false;
      if (filterStatus === 'done' && r.status !== 'done') return false;
      if (filterStatus === 'overdue' && (r.status === 'done' || !r.dueDate || r.dueDate >= today)) return false;
      if (filterType !== 'all' && r.type !== filterType) return false;
      return true;
    });

    const typeBadges = {
      payment: { cls: 'badge-warning', label: 'Payment Due' },
      delivery: { cls: 'badge-blue', label: 'Material Delivery' },
      deadline: { cls: 'badge-danger', label: 'Project Deadline' },
      task: { cls: 'badge-neutral', label: 'Site Task' },
    };

    container.innerHTML = `
      <div class="section-stack page-enter">
        <div class="page-header">
          <div>
            <h1 class="page-header-title">${escapeHtml(t('reminders'))}</h1>
            <p class="page-header-desc">${escapeHtml(t('remindersDesc'))}</p>
          </div>
          <div class="page-header-actions">
            <button type="button" class="btn btn-primary" id="rem-add-btn">${icon('plus', 16)} ${escapeHtml(t('addReminder'))}</button>
          </div>
        </div>

        <div class="kpi-grid">
          <div class="kpi-card tone-navy">
            <div class="kpi-label">Pending Reminders</div>
            <div class="kpi-value num">${alerts.pending.length}</div>
            <div class="kpi-meta">Active tasks &amp; schedules</div>
          </div>
          <div class="kpi-card ${alerts.overdue.length > 0 ? 'tone-danger' : 'tone-success'}">
            <div class="kpi-label">Overdue</div>
            <div class="kpi-value num">${alerts.overdue.length}</div>
            <div class="kpi-meta">${alerts.overdue.length > 0 ? 'Needs immediate attention' : 'All on schedule'}</div>
          </div>
          <div class="kpi-card tone-warning">
            <div class="kpi-label">Due Within 7 Days</div>
            <div class="kpi-value num">${alerts.dueSoon.length}</div>
            <div class="kpi-meta">Upcoming payments &amp; deliveries</div>
          </div>
        </div>

        <div class="toolbar">
          <div class="toolbar-group">
            <select id="rem-status-filter" class="form-control filter-select">
              <option value="pending" ${filterStatus === 'pending' ? 'selected' : ''}>Pending</option>
              <option value="overdue" ${filterStatus === 'overdue' ? 'selected' : ''}>Overdue Only</option>
              <option value="done" ${filterStatus === 'done' ? 'selected' : ''}>Completed</option>
              <option value="all" ${filterStatus === 'all' ? 'selected' : ''}>All Reminders</option>
            </select>
            <select id="rem-type-filter" class="form-control filter-select">
              <option value="all">All Categories</option>
              <option value="payment" ${filterType === 'payment' ? 'selected' : ''}>Payments</option>
              <option value="delivery" ${filterType === 'delivery' ? 'selected' : ''}>Material Deliveries</option>
              <option value="deadline" ${filterType === 'deadline' ? 'selected' : ''}>Project Deadlines</option>
              <option value="task" ${filterType === 'task' ? 'selected' : ''}>Site Tasks</option>
            </select>
          </div>
        </div>

        <div class="table-container">
          ${
            items.length === 0
              ? `<div class="empty-state" style="padding:36px;">
                  <div class="empty-state-icon">${icon('bell', 28)}</div>
                  <h3 class="empty-state-title">No reminders matching filter</h3>
                  <p class="empty-state-desc">Create reminders for vendor payments, steel/cement deliveries, inspection deadlines, or site follow-ups.</p>
                </div>`
              : `<table class="data-table">
                  <thead>
                    <tr>
                      <th>Ref #</th>
                      <th>Title &amp; Notes</th>
                      <th>Category</th>
                      <th>Project</th>
                      <th>Due Date</th>
                      <th>Priority</th>
                      <th>Status</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${items
                      .map((r) => {
                        const isOverdue = r.status !== 'done' && r.dueDate && r.dueDate < today;
                        const tb = typeBadges[r.type] || typeBadges.task;
                        return `
                          <tr style="${r.status === 'done' ? 'opacity:0.7;' : ''}">
                            <td><span class="badge badge-neutral">${escapeHtml(r.refNo || '—')}</span></td>
                            <td>
                              <div class="fw-700" style="${r.status === 'done' ? 'text-decoration:line-through;' : ''}">${escapeHtml(r.title)}</div>
                              ${r.notes ? `<div class="fs-xs text-muted">${escapeHtml(r.notes)}</div>` : ''}
                            </td>
                            <td><span class="badge ${tb.cls}">${escapeHtml(tb.label)}</span></td>
                            <td>${escapeHtml(r.projectId ? projMap.get(r.projectId) || '—' : 'General')}</td>
                            <td class="${isOverdue ? 'text-danger fw-700' : ''}">
                              ${formatDate(r.dueDate)}
                              ${isOverdue ? '<div class="fs-xs text-danger">OVERDUE</div>' : ''}
                            </td>
                            <td><span class="badge ${r.priority === 'high' ? 'badge-danger' : r.priority === 'low' ? 'badge-neutral' : 'badge-warning'}">${escapeHtml((r.priority || 'medium').toUpperCase())}</span></td>
                            <td><span class="badge ${r.status === 'done' ? 'badge-success' : 'badge-blue'}">${r.status === 'done' ? 'Done' : 'Pending'}</span></td>
                            <td>
                              <div class="table-actions">
                                <button type="button" class="btn btn-teal btn-sm rem-toggle-btn" data-id="${r.id}">${r.status === 'done' ? 'Reopen' : 'Done'}</button>
                                <button type="button" class="btn btn-secondary btn-icon btn-sm rem-edit-btn" data-id="${r.id}">${icon('edit', 14)}</button>
                                <button type="button" class="btn btn-danger-soft btn-icon btn-sm rem-del-btn" data-id="${r.id}">${icon('trash', 14)}</button>
                              </div>
                            </td>
                          </tr>
                        `;
                      })
                      .join('')}
                  </tbody>
                </table>`
          }
        </div>
      </div>
    `;

    container.querySelector('#rem-status-filter')?.addEventListener('change', (e) => {
      filterStatus = e.target.value;
      render();
    });
    container.querySelector('#rem-type-filter')?.addEventListener('change', (e) => {
      filterType = e.target.value;
      render();
    });
    container.querySelector('#rem-add-btn')?.addEventListener('click', () => openReminderModal(null, ctx));

    container.querySelectorAll('.rem-toggle-btn').forEach((b) => {
      b.addEventListener('click', async () => {
        const rem = state.reminders.find((x) => x.id === b.dataset.id);
        if (!rem) return;
        await RemindersRepo.save({ ...rem, status: rem.status === 'done' ? 'pending' : 'done' });
        showToast(rem.status === 'done' ? 'Reminder reopened.' : 'Reminder marked done.', 'success');
        await refresh();
      });
    });

    container.querySelectorAll('.rem-edit-btn').forEach((b) => {
      b.addEventListener('click', () => {
        const rem = state.reminders.find((x) => x.id === b.dataset.id);
        if (rem) openReminderModal(rem, ctx);
      });
    });

    container.querySelectorAll('.rem-del-btn').forEach((b) => {
      b.addEventListener('click', async () => {
        const rem = state.reminders.find((x) => x.id === b.dataset.id);
        if (!rem) return;
        const ok = await confirmDialog({
          title: 'Move Reminder to Recently Deleted?',
          message: `"${rem.title}" will be moved to Recently Deleted.`,
          danger: true,
        });
        if (ok) {
          await TrashRepo.moveReminderToTrash(rem.id);
          showToast('Moved to Recently Deleted.', 'info');
          await refresh();
        }
      });
    });
  };

  render();
}

export function openReminderModal(existing = null, ctx) {
  const { state, t, refresh } = ctx;
  const projects = state.projects || [];

  openModal({
    title: existing ? `Edit Reminder (${existing.refNo || ''})` : t('addReminder'),
    size: 'md',
    bodyHtml: `
      <form id="rem-form" class="form-grid">
        <div class="form-group form-span-2">
          <label class="form-label">Reminder Title <span class="req">*</span></label>
          <input type="text" name="title" class="form-control" required value="${escapeHtml(existing?.title || '')}" placeholder="e.g. Pay Rs. 150,000 Steel Balance / Lintel Pouring Inspection" />
        </div>
        <div class="form-group">
          <label class="form-label">Type</label>
          <select name="type" class="form-control">
            <option value="payment" ${existing?.type === 'payment' ? 'selected' : ''}>Payment Due</option>
            <option value="delivery" ${existing?.type === 'delivery' ? 'selected' : ''}>Material Delivery</option>
            <option value="deadline" ${existing?.type === 'deadline' ? 'selected' : ''}>Project Deadline</option>
            <option value="task" ${!existing || existing.type === 'task' ? 'selected' : ''}>Pending Task / Note</option>
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">Priority</label>
          <select name="priority" class="form-control">
            <option value="high" ${existing?.priority === 'high' ? 'selected' : ''}>High</option>
            <option value="medium" ${!existing || existing.priority === 'medium' ? 'selected' : ''}>Medium</option>
            <option value="low" ${existing?.priority === 'low' ? 'selected' : ''}>Low</option>
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">Project (Optional)</label>
          <select name="projectId" class="form-control">
            <option value="">General / All Sites</option>
            ${projects.map((p) => `<option value="${p.id}" ${existing?.projectId === p.id ? 'selected' : ''}>${escapeHtml(p.houseNumber)} — ${escapeHtml(p.name)}</option>`).join('')}
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">Due Date <span class="req">*</span></label>
          <input type="date" name="dueDate" class="form-control" required value="${escapeHtml(existing?.dueDate || todayISO())}" />
        </div>
        <div class="form-group form-span-2">
          <label class="form-label">Details / Notes</label>
          <textarea name="notes" class="form-control" rows="2">${escapeHtml(existing?.notes || '')}</textarea>
        </div>
      </form>
    `,
    footerHtml: `
      <button type="button" class="btn btn-secondary" id="rem-cancel">${escapeHtml(t('cancel'))}</button>
      <button type="submit" form="rem-form" class="btn btn-primary">${escapeHtml(t('save'))}</button>
    `,
    onMount: (backdrop, closeModal) => {
      backdrop.querySelector('#rem-cancel')?.addEventListener('click', closeModal);
      backdrop.querySelector('#rem-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const payload = {
          ...(existing || {}),
          title: fd.get('title'),
          type: fd.get('type'),
          priority: fd.get('priority'),
          projectId: fd.get('projectId') || null,
          dueDate: fd.get('dueDate'),
          notes: fd.get('notes'),
        };
        const check = validateReminder(payload);
        if (!check.valid) {
          showToast(check.errors[0], 'error');
          return;
        }
        await RemindersRepo.save(payload);
        closeModal();
        showToast('Reminder saved.', 'success');
        await refresh();
      });
    },
  });
}
