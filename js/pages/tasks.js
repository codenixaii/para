import { mountAppShell } from '../components/app-shell.js';
import { apiRequest } from '../services/api.js';
import { escapeHtml } from '../components/markdown.js';
import { showToast } from '../components/toast.js';

await mountAppShell({
  activeNav: 'tasks',
  pageTitle: 'Tasks'
});

const listEl = document.getElementById('tasks-list');
const projectSelect = document.getElementById('task-project');

async function loadProjects() {
  const { projects } = await apiRequest('/api/projects');
  (projects || []).forEach((p) => {
    const opt = document.createElement('option');
    opt.value = p.id;
    opt.textContent = p.name;
    projectSelect.appendChild(opt);
  });
}

async function loadTasks() {
  const { tasks } = await apiRequest('/api/tasks');
  const total = tasks.length;
  const done = tasks.filter((t) => t.status === 'done').length;
  const pct = total ? Math.round((done / total) * 100) : 0;
  document.getElementById('tasks-progress-label').textContent = `${done}/${total} (${pct}%) Complete`;
  document.getElementById('tasks-progress-bar').style.width = `${pct}%`;

  if (total === 0) {
    listEl.innerHTML = `<div class="card">No tasks yet. Add one above or ask PARA in chat to create tasks for you.</div>`;
    return;
  }

  listEl.innerHTML = tasks
    .map((t) => {
      const isDone = t.status === 'done';
      const dueStr = t.due_date ? new Date(t.due_date).toLocaleDateString() : 'No due date';
      return `
        <div class="card" style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;padding:14px 18px;">
          <div style="display:flex;align-items:center;gap:12px;min-width:220px;flex:1;">
            <input type="checkbox" class="task-toggle" data-id="${t.id}" ${isDone ? 'checked' : ''} aria-label="Mark completed" style="width:18px;height:18px;cursor:pointer;" />
            <div>
              <div style="font-weight:600;${isDone ? 'text-decoration:line-through;color:var(--text-muted);' : ''}">${escapeHtml(t.title)}</div>
              <div style="font-size:0.76rem;color:var(--text-muted);">
                Priority: <strong>${escapeHtml(t.priority)}</strong> · Due: ${escapeHtml(dueStr)}
                ${t.para_projects?.name ? ` · Project: ${escapeHtml(t.para_projects.name)}` : ''}
              </div>
            </div>
          </div>
          <div style="display:flex;gap:8px;align-items:center;">
            <span class="badge ${isDone ? 'connected' : ''}">${escapeHtml(t.status.replace('_', ' '))}</span>
            <button type="button" class="btn btn-danger btn-sm del-task-btn" data-id="${t.id}">Delete</button>
          </div>
        </div>
      `;
    })
    .join('');

  listEl.querySelectorAll('.task-toggle').forEach((cb) => {
    cb.addEventListener('change', async () => {
      await apiRequest('/api/tasks', {
        method: 'PATCH',
        body: JSON.stringify({ id: cb.getAttribute('data-id'), status: cb.checked ? 'done' : 'todo' })
      });
      await loadTasks();
    });
  });

  listEl.querySelectorAll('.del-task-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      await apiRequest(`/api/tasks?id=${encodeURIComponent(btn.getAttribute('data-id'))}`, { method: 'DELETE' });
      showToast('Task deleted');
      await loadTasks();
    });
  });
}

document.getElementById('create-task-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const dueVal = document.getElementById('task-due').value;
  await apiRequest('/api/tasks', {
    method: 'POST',
    body: JSON.stringify({
      title: document.getElementById('task-title').value.trim(),
      priority: document.getElementById('task-priority').value,
      due_date: dueVal ? new Date(dueVal).toISOString() : null,
      project_id: projectSelect.value || null
    })
  });
  e.target.reset();
  showToast('Task added');
  await loadTasks();
});

await Promise.all([loadProjects(), loadTasks()]);
