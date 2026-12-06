import { mountAppShell } from '../components/app-shell.js';
import { apiRequest } from '../services/api.js';
import { escapeHtml } from '../components/markdown.js';
import { showToast } from '../components/toast.js';

await mountAppShell({
  activeNav: 'projects',
  pageTitle: 'Projects'
});

const grid = document.getElementById('projects-grid');
const detailPanel = document.getElementById('project-detail-panel');

async function loadProjects() {
  const { projects } = await apiRequest('/api/projects');
  if (!projects || projects.length === 0) {
    grid.innerHTML = `<div class="card">No projects yet. Create one above to organize your conversations, tasks, and generated files.</div>`;
    return;
  }

  grid.innerHTML = projects
    .map(
      (p) => `
      <div class="card" style="display:flex;flex-direction:column;gap:10px;border-top:3px solid ${escapeHtml(p.color_accent || '#6D28D9')};">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <strong style="font-size:1.02rem;">${escapeHtml(p.name)}</strong>
          <span class="badge">${escapeHtml(p.status)}</span>
        </div>
        <p style="margin:0;font-size:0.85rem;color:var(--text-secondary);">${escapeHtml(p.description || 'No description')}</p>
        <div style="display:flex;gap:8px;margin-top:auto;padding-top:8px;">
          <button type="button" class="btn btn-sm inspect-proj-btn" data-id="${p.id}">Inspect Workspace</button>
          <button type="button" class="btn btn-danger btn-sm del-proj-btn" data-id="${p.id}">Delete</button>
        </div>
      </div>`
    )
    .join('');

  grid.querySelectorAll('.inspect-proj-btn').forEach((btn) => {
    btn.addEventListener('click', () => inspectProject(btn.getAttribute('data-id')));
  });

  grid.querySelectorAll('.del-proj-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      await apiRequest(`/api/projects?id=${encodeURIComponent(btn.getAttribute('data-id'))}`, { method: 'DELETE' });
      detailPanel.style.display = 'none';
      showToast('Project deleted');
      await loadProjects();
    });
  });
}

async function inspectProject(id) {
  const data = await apiRequest(`/api/projects?id=${encodeURIComponent(id)}`);
  const { project, conversations, tasks, generated_content } = data;
  detailPanel.style.display = 'block';
  detailPanel.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
      <h3 style="margin:0;">${escapeHtml(project.name)}</h3>
      <button type="button" class="btn btn-sm" id="close-proj-detail">Close</button>
    </div>
    <p style="color:var(--text-secondary);font-size:0.88rem;"><strong>Context:</strong> ${escapeHtml(project.project_context || 'None')}</p>
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:14px;margin-top:12px;">
      <div>
        <h4 style="margin:0 0 8px;font-size:0.85rem;color:var(--brand-aqua);">Conversations (${conversations.length})</h4>
        ${conversations.map((c) => `<div style="font-size:0.82rem;margin-bottom:4px;"><a href="/chat.html?id=${c.id}">${escapeHtml(c.title)}</a></div>`).join('') || '<div style="font-size:0.8rem;color:var(--text-muted);">None</div>'}
      </div>
      <div>
        <h4 style="margin:0 0 8px;font-size:0.85rem;color:var(--brand-aqua);">Tasks (${tasks.length})</h4>
        ${tasks.map((t) => `<div style="font-size:0.82rem;margin-bottom:4px;">[${escapeHtml(t.status)}] ${escapeHtml(t.title)}</div>`).join('') || '<div style="font-size:0.8rem;color:var(--text-muted);">None</div>'}
      </div>
      <div>
        <h4 style="margin:0 0 8px;font-size:0.85rem;color:var(--brand-aqua);">Generated Files (${generated_content.length})</h4>
        ${generated_content.map((g) => `<div style="font-size:0.82rem;margin-bottom:4px;"><a href="/library.html">${escapeHtml(g.title)}</a></div>`).join('') || '<div style="font-size:0.8rem;color:var(--text-muted);">None</div>'}
      </div>
    </div>
  `;
  document.getElementById('close-proj-detail').addEventListener('click', () => {
    detailPanel.style.display = 'none';
  });
}

document.getElementById('create-project-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  await apiRequest('/api/projects', {
    method: 'POST',
    body: JSON.stringify({
      name: document.getElementById('proj-name').value.trim(),
      description: document.getElementById('proj-desc').value.trim(),
      project_context: document.getElementById('proj-context').value.trim()
    })
  });
  e.target.reset();
  showToast('Project created');
  await loadProjects();
});

await loadProjects();
