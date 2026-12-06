import { mountAppShell } from '../components/app-shell.js';
import { apiRequest } from '../services/api.js';
import { escapeHtml } from '../components/markdown.js';
import { showToast } from '../components/toast.js';

await mountAppShell({
  activeNav: 'integrations',
  pageTitle: 'Connected Apps'
});

const APP_ICONS = {
  gmail: '✉',
  googlecalendar: '📅',
  googledrive: '▲',
  googledocs: '📄',
  googlesheets: '📊',
  github: '⌘',
  discord: '💬',
  slack: '#',
  notion: '▣',
  telegram: '✈'
};

const grid = document.getElementById('integrations-grid');
const banner = document.getElementById('composio-banner');

async function verifyCallbackIfPresent() {
  const params = new URLSearchParams(window.location.search);
  const connectedApp = params.get('connected');
  if (connectedApp) {
    try {
      const res = await apiRequest('/api/integrations/callback', {
        method: 'POST',
        body: JSON.stringify({ app_slug: connectedApp })
      });
      if (res.verified) {
        showToast(`${connectedApp} connected successfully!`);
      } else {
        showToast(`Completed OAuth flow for ${connectedApp}. Checking status...`);
      }
      const url = new URL(window.location.href);
      url.searchParams.delete('connected');
      window.history.replaceState({}, '', url);
    } catch (err) {
      showToast(err.message);
    }
  }
}

async function loadIntegrations() {
  try {
    const data = await apiRequest('/api/integrations');
    if (!data.composioConfigured) {
      banner.style.display = 'block';
      banner.innerHTML = `<strong>Composio Not Configured:</strong> Configure your server Composio environment variable in Vercel to enable live OAuth connections.`;
    } else if (data.composioError) {
      banner.style.display = 'block';
      banner.innerHTML = `<strong>Composio Notice:</strong> ${escapeHtml(data.composioError)}`;
    } else {
      banner.style.display = 'none';
    }

    grid.innerHTML = (data.integrations || [])
      .map((app) => {
        const isConnected = app.status === 'connected';
        const isProblem = app.status === 'expired' || app.status === 'revoked' || app.status === 'error';
        const badgeClass = isConnected ? 'connected' : isProblem ? 'danger' : '';
        const statusLabel = app.status.charAt(0).toUpperCase() + app.status.slice(1);
        const icon = APP_ICONS[app.slug] || '🔌';

        return `
          <div class="card" style="display:flex;flex-direction:column;gap:12px;">
            <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:10px;">
              <div style="display:flex;align-items:center;gap:12px;">
                <div style="width:42px;height:42px;border-radius:12px;background:var(--bg-elevated);border:1px solid var(--border-subtle);display:flex;align-items:center;justify-content:center;font-size:1.25rem;">
                  ${icon}
                </div>
                <div>
                  <div style="font-weight:700;font-size:1rem;">${escapeHtml(app.name)}</div>
                  <div style="font-size:0.74rem;color:var(--text-muted);">${escapeHtml(app.category)}</div>
                </div>
              </div>
              <span class="badge ${badgeClass}">${escapeHtml(statusLabel)}</span>
            </div>

            <p style="margin:0;font-size:0.85rem;color:var(--text-secondary);flex:1;">
              ${escapeHtml(app.description)}
            </p>

            <div>
              <div style="font-size:0.72rem;font-weight:600;color:var(--text-muted);margin-bottom:6px;">AVAILABLE PERMISSIONS</div>
              <div style="display:flex;flex-wrap:wrap;gap:5px;">
                ${(app.permissions || []).map((p) => `<span class="badge" style="font-size:0.7rem;">${escapeHtml(p)}</span>`).join('')}
              </div>
            </div>

            <div style="display:flex;gap:8px;padding-top:6px;">
              ${
                isConnected
                  ? `<button type="button" class="btn btn-danger btn-sm disconnect-btn" data-slug="${app.slug}" style="flex:1;">Disconnect</button>`
                  : `<button type="button" class="btn btn-primary btn-sm connect-btn" data-slug="${app.slug}" style="flex:1;">${
                      isProblem ? 'Reconnect' : 'Connect'
                    }</button>`
              }
            </div>
          </div>
        `;
      })
      .join('');

    grid.querySelectorAll('.connect-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const slug = btn.getAttribute('data-slug');
        btn.disabled = true;
        btn.textContent = 'Authorizing...';
        try {
          const res = await apiRequest('/api/integrations/connect', {
            method: 'POST',
            body: JSON.stringify({ app_slug: slug })
          });
          if (res.redirect_url) {
            window.location.href = res.redirect_url;
          }
        } catch (err) {
          showToast(err.message);
          btn.disabled = false;
          btn.textContent = 'Connect';
        }
      });
    });

    grid.querySelectorAll('.disconnect-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const slug = btn.getAttribute('data-slug');
        btn.disabled = true;
        btn.textContent = 'Disconnecting...';
        try {
          await apiRequest('/api/integrations/disconnect', {
            method: 'POST',
            body: JSON.stringify({ app_slug: slug })
          });
          showToast(`Disconnected ${slug}`);
          await loadIntegrations();
        } catch (err) {
          showToast(err.message);
          btn.disabled = false;
          btn.textContent = 'Disconnect';
        }
      });
    });
  } catch (err) {
    grid.innerHTML = `<div class="card">Failed to load integrations: ${escapeHtml(err.message)}</div>`;
  }
}

document.getElementById('refresh-integrations-btn').addEventListener('click', loadIntegrations);

await verifyCallbackIfPresent();
await loadIntegrations();
