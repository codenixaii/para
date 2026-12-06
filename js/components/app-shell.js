import { requireAuth } from '../services/supabase-client.js';
import { apiRequest } from '../services/api.js';
import { escapeHtml } from './markdown.js';
import './para-orb.js';

const NAV_ITEMS = [
  { id: 'chat', label: 'Workspace Chat', href: '/chat.html', icon: '💬' },
  { id: 'projects', label: 'Projects', href: '/projects.html', icon: '📁' },
  { id: 'integrations', label: 'Connected Apps', href: '/integrations.html', icon: '🔌' },
  { id: 'tasks', label: 'Tasks', href: '/tasks.html', icon: '✓' },
  { id: 'library', label: 'Generated Content', href: '/library.html', icon: '✦' },
  { id: 'settings', label: 'Memory & Settings', href: '/settings.html', icon: '⚙' }
];

export function initTheme() {
  const saved = localStorage.getItem('para_theme') || 'dark';
  document.documentElement.setAttribute('data-theme', saved);
  return saved;
}

export function toggleTheme() {
  const current = document.documentElement.getAttribute('data-theme') || 'dark';
  const next = current === 'dark' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', next);
  localStorage.setItem('para_theme', next);
  return next;
}

/**
 * Mounts the shared PARA workspace shell around a page's main content slot.
 * Enforces authentication first—redirects unauthenticated users to /auth.html.
 */
export async function mountAppShell({ activeNav, pageTitle, onSelectConversation, onNewChat } = {}) {
  initTheme();
  const session = await requireAuth();
  if (!session) return null;

  const user = session.user;
  const displayName = user.user_metadata?.full_name || user.email?.split('@')[0] || 'User';
  const initials = displayName.slice(0, 2).toUpperCase();

  const root = document.getElementById('app-root');
  const existingMain = root.innerHTML;
  root.innerHTML = '';

  const shell = document.createElement('div');
  shell.className = 'app-shell';
  if (localStorage.getItem('para_sidebar_collapsed') === '1') {
    shell.classList.add('sidebar-collapsed');
  }

  shell.innerHTML = `
    <aside class="sidebar" aria-label="Primary Navigation">
      <div class="sidebar-header">
        <a href="/chat.html" class="brand-lockup" aria-label="PARA Home">
          <para-orb size="xs" state="idle"></para-orb>
          <div class="brand-text">
            <span class="brand-name">PARA <span class="brand-badge">CODENIX</span></span>
            <span class="brand-sub">Your Intelligence. Your World.</span>
          </div>
        </a>
        <button type="button" class="icon-btn" id="collapse-sidebar-btn" title="Toggle sidebar" aria-label="Toggle sidebar">
          ⇄
        </button>
      </div>

      <div class="sidebar-actions">
        <button type="button" class="btn-new-chat" id="sidebar-new-chat">
          <span>＋</span>
          <span class="nav-label">New Chat</span>
        </button>
        <div class="sidebar-search-wrap">
          <span class="sidebar-search-icon">⌕</span>
          <input type="search" class="sidebar-search" id="sidebar-conv-search" placeholder="Search conversations..." aria-label="Search conversations" />
        </div>
      </div>

      <div class="sidebar-scroll">
        <nav class="sidebar-nav">
          ${NAV_ITEMS.map(
            (item) => `
            <a href="${item.href}" class="nav-item ${activeNav === item.id ? 'active' : ''}">
              <span aria-hidden="true">${item.icon}</span>
              <span class="nav-label">${item.label}</span>
            </a>`
          ).join('')}
        </nav>

        <div class="sidebar-section-title">Chat History</div>
        <div class="history-list" id="sidebar-history-list">
          <div style="padding:8px 10px;font-size:0.78rem;color:var(--text-muted);">Loading...</div>
        </div>
      </div>

      <div class="sidebar-footer">
        <div class="quota-card" id="sidebar-quota-card" title="Resets daily at 00:00 UTC">
          <span class="quota-dot" id="sidebar-quota-dot"></span>
          <span class="quota-text" id="sidebar-quota-text">40 / 40 messages remaining</span>
        </div>
        <a href="/profile.html" class="user-chip ${activeNav === 'profile' ? 'active' : ''}">
          <span class="user-avatar">${escapeHtml(initials)}</span>
          <div class="nav-label" style="min-width:0;flex:1;">
            <div style="font-size:0.84rem;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(displayName)}</div>
            <div style="font-size:0.7rem;color:var(--text-muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(user.email || '')}</div>
          </div>
        </a>
      </div>
    </aside>

    <div class="main-area">
      <header class="topbar">
        <div class="topbar-left">
          <button type="button" class="icon-btn mobile-menu-btn" id="mobile-menu-btn" aria-label="Open menu">☰</button>
          <h1 class="page-title" id="topbar-title">${escapeHtml(pageTitle || 'PARA Workspace')}</h1>
        </div>
        <div class="topbar-right">
          <div id="topbar-slot"></div>
          <button type="button" class="icon-btn" id="theme-toggle-btn" title="Toggle Dark/Light Theme" aria-label="Toggle theme">◐</button>
        </div>
      </header>
      <div id="shell-content-slot" style="flex:1;display:flex;flex-direction:column;min-height:0;overflow:hidden;"></div>
    </div>
  `;

  root.appendChild(shell);
  const contentSlot = document.getElementById('shell-content-slot');
  contentSlot.innerHTML = existingMain;

  // Sidebar collapse & mobile drawer
  document.getElementById('collapse-sidebar-btn').addEventListener('click', () => {
    shell.classList.toggle('sidebar-collapsed');
    localStorage.setItem('para_sidebar_collapsed', shell.classList.contains('sidebar-collapsed') ? '1' : '0');
  });

  document.getElementById('mobile-menu-btn').addEventListener('click', () => {
    shell.classList.toggle('mobile-sidebar-open');
  });

  document.getElementById('theme-toggle-btn').addEventListener('click', () => {
    toggleTheme();
  });

  document.getElementById('sidebar-new-chat').addEventListener('click', () => {
    if (onNewChat) {
      onNewChat();
    } else {
      window.location.href = '/chat.html';
    }
  });

  async function refreshQuota() {
    try {
      const q = await apiRequest('/api/usage');
      updateQuotaUI(q);
      return q;
    } catch {
      return null;
    }
  }

  function updateQuotaUI(q) {
    if (!q) return;
    const textEl = document.getElementById('sidebar-quota-text');
    const dotEl = document.getElementById('sidebar-quota-dot');
    if (textEl) {
      textEl.textContent = `${q.remaining} / ${q.daily_limit} messages remaining`;
    }
    if (dotEl) {
      dotEl.className = 'quota-dot';
      if (q.remaining === 0) dotEl.classList.add('empty');
      else if (q.remaining <= 8) dotEl.classList.add('warn');
    }
  }

  async function refreshHistory(search = '') {
    const listEl = document.getElementById('sidebar-history-list');
    try {
      const qs = search ? `?q=${encodeURIComponent(search)}` : '';
      const { conversations } = await apiRequest(`/api/conversations${qs}`);
      if (!conversations || conversations.length === 0) {
        listEl.innerHTML = `<div style="padding:8px 10px;font-size:0.78rem;color:var(--text-muted);">No conversations yet</div>`;
        return;
      }
      const activeId = new URLSearchParams(window.location.search).get('id');
      listEl.innerHTML = conversations
        .map(
          (c) => `
          <div class="history-item ${c.id === activeId ? 'active' : ''}" data-conv-id="${c.id}">
            <span class="history-title" title="${escapeHtml(c.title)}">${escapeHtml(c.title)}</span>
            <button type="button" class="history-del" data-del-id="${c.id}" title="Delete conversation" aria-label="Delete conversation">✕</button>
          </div>`
        )
        .join('');

      listEl.querySelectorAll('.history-item').forEach((row) => {
        row.addEventListener('click', (e) => {
          if (e.target.closest('.history-del')) return;
          const convId = row.getAttribute('data-conv-id');
          shell.classList.remove('mobile-sidebar-open');
          if (onSelectConversation) {
            onSelectConversation(convId);
          } else {
            window.location.href = `/chat.html?id=${encodeURIComponent(convId)}`;
          }
        });
      });

      listEl.querySelectorAll('.history-del').forEach((btn) => {
        btn.addEventListener('click', async (e) => {
          e.stopPropagation();
          const delId = btn.getAttribute('data-del-id');
          await apiRequest(`/api/conversations?id=${encodeURIComponent(delId)}`, { method: 'DELETE' });
          await refreshHistory(document.getElementById('sidebar-conv-search').value);
        });
      });
    } catch {
      listEl.innerHTML = `<div style="padding:8px 10px;font-size:0.78rem;color:var(--text-muted);">Unable to load history</div>`;
    }
  }

  let searchTimer = null;
  document.getElementById('sidebar-conv-search').addEventListener('input', (e) => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => refreshHistory(e.target.value.trim()), 240);
  });

  await Promise.all([refreshQuota(), refreshHistory()]);

  return {
    session,
    user,
    refreshQuota,
    updateQuotaUI,
    refreshHistory
  };
}
