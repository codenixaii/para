import { mountAppShell } from '../components/app-shell.js';
import { apiRequest } from '../services/api.js';
import { supabase } from '../services/supabase-client.js';
import { escapeHtml } from '../components/markdown.js';
import { showToast } from '../components/toast.js';

const shell = await mountAppShell({
  activeNav: 'settings',
  pageTitle: 'Memory & Settings'
});

const themeSel = document.getElementById('pref-theme');
const personaSel = document.getElementById('pref-persona');
const memList = document.getElementById('memory-list');

themeSel.value = localStorage.getItem('para_theme') || 'dark';

async function loadProfilePrefs() {
  const { data } = await supabase.from('para_profiles').select('*').eq('id', shell.user.id).maybeSingle();
  if (data) {
    if (data.preferred_theme) themeSel.value = data.preferred_theme;
    if (data.agent_persona) personaSel.value = data.agent_persona;
  }
}

document.getElementById('save-prefs-btn').addEventListener('click', async () => {
  const theme = themeSel.value;
  document.documentElement.setAttribute('data-theme', theme);
  localStorage.setItem('para_theme', theme);
  await supabase.from('para_profiles').upsert({
    id: shell.user.id,
    email: shell.user.email,
    preferred_theme: theme,
    agent_persona: personaSel.value
  });
  showToast('Preferences saved');
});

async function loadMemories() {
  const { memories } = await apiRequest('/api/memory');
  if (!memories || memories.length === 0) {
    memList.innerHTML = `<div style="color:var(--text-muted);font-size:0.86rem;">No saved memories yet.</div>`;
    return;
  }
  memList.innerHTML = memories
    .map(
      (m) => `
      <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;padding:12px;border-radius:10px;background:var(--bg-elevated);border:1px solid var(--border-subtle);">
        <div>
          <div style="display:flex;align-items:center;gap:8px;margin-bottom:4px;">
            <span class="badge">${escapeHtml(m.category)}</span>
            <strong>${escapeHtml(m.title)}</strong>
          </div>
          <div style="font-size:0.86rem;color:var(--text-secondary);">${escapeHtml(m.content)}</div>
        </div>
        <button type="button" class="btn btn-danger btn-sm del-mem-btn" data-id="${m.id}">Delete</button>
      </div>`
    )
    .join('');

  memList.querySelectorAll('.del-mem-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      await apiRequest(`/api/memory?id=${encodeURIComponent(btn.getAttribute('data-id'))}`, { method: 'DELETE' });
      showToast('Memory deleted');
      await loadMemories();
    });
  });
}

document.getElementById('add-memory-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  await apiRequest('/api/memory', {
    method: 'POST',
    body: JSON.stringify({
      category: document.getElementById('mem-category').value,
      title: document.getElementById('mem-title').value.trim(),
      content: document.getElementById('mem-content').value.trim()
    })
  });
  e.target.reset();
  showToast('Memory saved');
  await loadMemories();
});

await Promise.all([loadProfilePrefs(), loadMemories()]);
