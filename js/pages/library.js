import { mountAppShell } from '../components/app-shell.js';
import { apiRequest } from '../services/api.js';
import { escapeHtml } from '../components/markdown.js';
import { showToast } from '../components/toast.js';

await mountAppShell({
  activeNav: 'library',
  pageTitle: 'Generated Content'
});

const grid = document.getElementById('library-grid');
const drawer = document.getElementById('lib-preview-drawer');
const iframe = document.getElementById('lib-iframe');
let activeItem = null;

async function loadLibrary() {
  const { items } = await apiRequest('/api/library');
  if (!items || items.length === 0) {
    grid.innerHTML = `<div class="card">No generated designs or animations yet. Switch to Creative Studio or Animation Studio in Workspace Chat to create one.</div>`;
    return;
  }

  grid.innerHTML = items
    .map(
      (item) => `
      <div class="card" style="display:flex;flex-direction:column;gap:10px;">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;">
          <strong style="font-size:0.98rem;">${escapeHtml(item.title)}</strong>
          <span class="badge">${escapeHtml(item.content_type.replace('_', ' '))}</span>
        </div>
        <div style="font-size:0.76rem;color:var(--text-muted);">
          Created ${new Date(item.created_at).toLocaleString()}
        </div>
        <div style="display:flex;gap:8px;margin-top:auto;padding-top:8px;">
          <button type="button" class="btn btn-primary btn-sm preview-lib-btn" data-id="${item.id}">Preview</button>
          <button type="button" class="btn btn-danger btn-sm del-lib-btn" data-id="${item.id}">Delete</button>
        </div>
      </div>`
    )
    .join('');

  grid.querySelectorAll('.preview-lib-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeItem = items.find((i) => i.id === btn.getAttribute('data-id'));
      if (!activeItem) return;
      document.getElementById('lib-preview-title').textContent = activeItem.title;
      iframe.srcdoc = activeItem.html_code || '';
      drawer.classList.remove('hidden');
    });
  });

  grid.querySelectorAll('.del-lib-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      await apiRequest(`/api/library?id=${encodeURIComponent(btn.getAttribute('data-id'))}`, { method: 'DELETE' });
      drawer.classList.add('hidden');
      showToast('Item deleted');
      await loadLibrary();
    });
  });
}

document.getElementById('lib-close-btn').addEventListener('click', () => drawer.classList.add('hidden'));
document.getElementById('lib-copy-btn').addEventListener('click', () => {
  if (!activeItem) return;
  navigator.clipboard.writeText(activeItem.html_code || '');
  showToast('HTML copied');
});
document.getElementById('lib-export-btn').addEventListener('click', () => {
  if (!activeItem) return;
  const blob = new Blob([activeItem.html_code || ''], { type: 'text/html;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${activeItem.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.html`;
  a.click();
});
document.getElementById('lib-fullscreen-btn').addEventListener('click', () => {
  if (iframe.requestFullscreen) iframe.requestFullscreen();
});

await loadLibrary();
