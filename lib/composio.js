import { Composio } from '@composio/core';

export const SUPPORTED_INTEGRATIONS = [
  {
    slug: 'gmail',
    name: 'Gmail',
    description: 'Read threads, search your inbox, draft replies, and send emails with confirmation.',
    category: 'Communication',
    permissions: ['Read emails', 'Search threads', 'Create drafts', 'Send emails (with confirmation)']
  },
  {
    slug: 'googlecalendar',
    name: 'Google Calendar',
    description: 'Check availability, view upcoming events, schedule meetings, and update invites.',
    category: 'Productivity',
    permissions: ['View calendars', 'List events', 'Create events', 'Update/delete events']
  },
  {
    slug: 'googledrive',
    name: 'Google Drive',
    description: 'Search files, inspect folders, organize documents, and manage sharing permissions.',
    category: 'Storage',
    permissions: ['Search files', 'Read metadata', 'Organize folders', 'Share files (with confirmation)']
  },
  {
    slug: 'googledocs',
    name: 'Google Docs',
    description: 'Create, read, and edit structured documents directly from Para.',
    category: 'Documents',
    permissions: ['Read documents', 'Create documents', 'Append & edit text']
  },
  {
    slug: 'googlesheets',
    name: 'Google Sheets',
    description: 'Read spreadsheet ranges, append rows, and update structured data tables.',
    category: 'Data',
    permissions: ['Read spreadsheets', 'Create sheets', 'Update cells & rows']
  },
  {
    slug: 'github',
    name: 'GitHub',
    description: 'Inspect repositories, issues, pull requests, and automate developer workflows.',
    category: 'Developer',
    permissions: ['Read repositories', 'Search code & issues', 'Create issues & comments']
  },
  {
    slug: 'discord',
    name: 'Discord',
    description: 'Read server channels and post updates to your connected Discord communities.',
    category: 'Communication',
    permissions: ['List channels', 'Read messages', 'Send messages (with confirmation)']
  },
  {
    slug: 'slack',
    name: 'Slack',
    description: 'Search workspace channels, summarize discussions, and send team updates.',
    category: 'Communication',
    permissions: ['List channels', 'Read messages', 'Post messages (with confirmation)']
  },
  {
    slug: 'notion',
    name: 'Notion',
    description: 'Search pages and databases, read notes, and create structured Notion pages.',
    category: 'Knowledge',
    permissions: ['Search workspace', 'Read pages & databases', 'Create & update pages']
  },
  {
    slug: 'telegram',
    name: 'Telegram',
    description: 'Connect Telegram bot/channel workflows where supported to read and dispatch updates.',
    category: 'Messaging',
    permissions: ['Read updates', 'Send messages (with confirmation)']
  }
];

export function getComposioEntityId(userId) {
  return `para_user_${userId}`;
}

export function getComposioClient() {
  const apiKey = process.env.COMPOSIO_API;
  if (!apiKey) {
    return null;
  }
  return new Composio({ apiKey });
}

function mapComposioStatus(rawStatus) {
  const s = String(rawStatus || '').toUpperCase();
  if (s === 'ACTIVE' || s === 'CONNECTED') return 'connected';
  if (s === 'INITIATED' || s === 'INITIALIZING' || s === 'PENDING') return 'pending';
  if (s === 'EXPIRED') return 'expired';
  if (s === 'REVOKED' || s === 'INACTIVE') return 'revoked';
  if (s === 'FAILED' || s === 'ERROR') return 'error';
  return 'disconnected';
}

/**
 * Fetches live connected accounts from Composio for this specific user ONLY,
 * and reconciles them with `para_integrations` in Supabase.
 */
export async function listUserIntegrations(supabase, userId) {
  const entityId = getComposioEntityId(userId);
  const composio = getComposioClient();

  const { data: dbRows } = await supabase
    .from('para_integrations')
    .select('*')
    .eq('user_id', userId);

  const dbBySlug = new Map((dbRows || []).map((r) => [r.app_slug, r]));
  const liveBySlug = new Map();
  let composioConfigured = Boolean(composio);
  let composioError = null;

  if (composio) {
    try {
      const response = await composio.connectedAccounts.list({
        userIds: [entityId]
      });
      const items = response?.items || response?.data || (Array.isArray(response) ? response : []);
      for (const acc of items) {
        const slug = String(acc?.toolkit?.slug || acc?.appName || acc?.appUniqueId || '').toLowerCase();
        if (!slug) continue;
        const mappedStatus = mapComposioStatus(acc.status);
        // Prefer an active connection if multiple exist for the same toolkit
        const existing = liveBySlug.get(slug);
        if (!existing || mappedStatus === 'connected') {
          liveBySlug.set(slug, {
            id: acc.id,
            status: mappedStatus,
            rawStatus: acc.status,
            createdAt: acc.createdAt || null
          });
        }
      }

      // Sync live state to Supabase para_integrations (no raw tokens stored)
      for (const def of SUPPORTED_INTEGRATIONS) {
        const live = liveBySlug.get(def.slug);
        const existingDb = dbBySlug.get(def.slug);
        if (live) {
          await supabase.from('para_integrations').upsert(
            {
              user_id: userId,
              app_slug: def.slug,
              app_name: def.name,
              composio_entity_id: entityId,
              composio_connection_id: live.id,
              status: live.status,
              scopes: def.permissions,
              connected_at: live.status === 'connected' ? existingDb?.connected_at || new Date().toISOString() : existingDb?.connected_at,
              last_verified_at: new Date().toISOString()
            },
            { onConflict: 'user_id,app_slug' }
          );
        } else if (existingDb && existingDb.status !== 'disconnected') {
          await supabase
            .from('para_integrations')
            .update({
              status: 'disconnected',
              composio_connection_id: null,
              last_verified_at: new Date().toISOString()
            })
            .eq('id', existingDb.id)
            .eq('user_id', userId);
        }
      }
    } catch (err) {
      composioError = err.message || 'Unable to verify live Composio connections.';
    }
  }

  const integrations = SUPPORTED_INTEGRATIONS.map((def) => {
    const live = liveBySlug.get(def.slug);
    const db = dbBySlug.get(def.slug);
    const status = live ? live.status : db?.status || 'disconnected';
    return {
      ...def,
      status,
      connection_id: live?.id || db?.composio_connection_id || null,
      connected_at: db?.connected_at || null,
      last_verified_at: live ? new Date().toISOString() : db?.last_verified_at || null
    };
  });

  return {
    composioConfigured,
    composioError,
    entityId,
    integrations
  };
}

/**
 * Creates a user-specific OAuth connection link via Composio SDK.
 */
export async function initiateIntegrationConnection(supabase, userId, appSlug, callbackUrl) {
  const def = SUPPORTED_INTEGRATIONS.find((i) => i.slug === appSlug);
  if (!def) {
    const err = new Error(`Unsupported integration: ${appSlug}`);
    err.status = 400;
    throw err;
  }

  const composio = getComposioClient();
  if (!composio) {
    const err = new Error('COMPOSIO_API is not configured on the server.');
    err.status = 503;
    err.code = 'MISSING_COMPOSIO_API';
    throw err;
  }

  const entityId = getComposioEntityId(userId);

  // Find auth config for this toolkit
  const authConfigsResp = await composio.authConfigs.list({ toolkit: appSlug });
  const authConfigs = authConfigsResp?.items || authConfigsResp?.data || [];
  let authConfigId = authConfigs[0]?.id;

  // Fallback: create a Composio-managed auth config if none exists yet for the project
  if (!authConfigId && typeof composio.authConfigs?.create === 'function') {
    const created = await composio.authConfigs.create(appSlug, {
      type: 'use_composio_managed_auth'
    });
    authConfigId = created?.id;
  }

  if (!authConfigId) {
    const err = new Error(
      `No Auth Config found in Composio for ${def.name} (${appSlug}). Please enable ${def.name} in your Composio dashboard.`
    );
    err.status = 422;
    throw err;
  }

  const connectionRequest = await composio.connectedAccounts.link(entityId, authConfigId, {
    callbackUrl
  });

  const redirectUrl = connectionRequest?.redirectUrl || connectionRequest?.redirect_url;
  const connectionId = connectionRequest?.id || connectionRequest?.connectedAccountId || null;

  if (!redirectUrl) {
    throw new Error(`Composio did not return an authorization URL for ${def.name}.`);
  }

  await supabase.from('para_integrations').upsert(
    {
      user_id: userId,
      app_slug: def.slug,
      app_name: def.name,
      composio_entity_id: entityId,
      composio_connection_id: connectionId,
      status: 'pending',
      scopes: def.permissions,
      last_verified_at: new Date().toISOString()
    },
    { onConflict: 'user_id,app_slug' }
  );

  return {
    app_slug: def.slug,
    app_name: def.name,
    redirect_url: redirectUrl,
    connection_id: connectionId
  };
}

/**
 * Disconnects and revokes a user's Composio connected account.
 */
export async function disconnectIntegration(supabase, userId, appSlug) {
  const composio = getComposioClient();
  const entityId = getComposioEntityId(userId);

  const { data: existing } = await supabase
    .from('para_integrations')
    .select('*')
    .eq('user_id', userId)
    .eq('app_slug', appSlug)
    .maybeSingle();

  if (composio) {
    try {
      const listResp = await composio.connectedAccounts.list({
        userIds: [entityId],
        toolkitSlugs: [appSlug]
      });
      const items = listResp?.items || listResp?.data || [];
      for (const acc of items) {
        if (typeof composio.connectedAccounts.delete === 'function') {
          await composio.connectedAccounts.delete(acc.id);
        } else if (typeof composio.connectedAccounts.revoke === 'function') {
          await composio.connectedAccounts.revoke(acc.id);
        }
      }
    } catch (err) {
      // If connection was already removed on Composio, continue local cleanup
      if (existing?.composio_connection_id && typeof composio.connectedAccounts.delete === 'function') {
        await composio.connectedAccounts.delete(existing.composio_connection_id).catch(() => {});
      }
    }
  }

  await supabase
    .from('para_integrations')
    .update({
      status: 'disconnected',
      composio_connection_id: null,
      last_verified_at: new Date().toISOString()
    })
    .eq('user_id', userId)
    .eq('app_slug', appSlug);

  return { app_slug: appSlug, status: 'disconnected' };
}

/**
 * Dynamically retrieves OpenAI-compatible tool definitions ONLY for the user's
 * currently connected & active Composio toolkits.
 */
export async function getAuthorizedComposioTools(supabase, userId) {
  const composio = getComposioClient();
  if (!composio) return { tools: [], connectedApps: [] };

  const { integrations } = await listUserIntegrations(supabase, userId);
  const connectedApps = integrations.filter((i) => i.status === 'connected').map((i) => i.slug);

  if (connectedApps.length === 0) {
    return { tools: [], connectedApps: [] };
  }

  const entityId = getComposioEntityId(userId);
  try {
    const rawTools = await composio.tools.get(entityId, {
      toolkits: connectedApps,
      limit: 30
    });
    const tools = Array.isArray(rawTools) ? rawTools : rawTools?.items || [];
    return { tools, connectedApps };
  } catch (err) {
    console.error('Composio tools.get error:', err.message);
    return { tools: [], connectedApps };
  }
}

/**
 * Executes a Composio tool strictly under the authenticated user's entityId.
 */
export async function executeComposioTool(userId, toolSlug, args) {
  const composio = getComposioClient();
  if (!composio) {
    return { successful: false, error: 'COMPOSIO_API is not configured on the server.' };
  }
  const entityId = getComposioEntityId(userId);
  try {
    const result = await composio.tools.execute(toolSlug, {
      userId: entityId,
      arguments: args || {}
    });
    return {
      successful: result?.successful !== false,
      data: result?.data ?? result,
      error: result?.error || null
    };
  } catch (err) {
    const msg = err?.message || 'Tool execution failed';
    const isAuthIssue = /expired|revoked|unauthorized|401|connected account/i.test(msg);
    return {
      successful: false,
      authExpired: isAuthIssue,
      error: isAuthIssue
        ? `External account authorization expired or was revoked (${msg}). Please reconnect the app in Connected Apps.`
        : msg
    };
  }
}
