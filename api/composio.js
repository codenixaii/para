// Vercel Serverless Function: /api/composio
// Uses COMPOSIO_API for user account linking & Supabase Auth guard

const SUPABASE_URL = 'https://rnlwrngfgvznndlekmrz.supabase.co';
const SUPABASE_KEY = 'sb_publishable_mtI0_ZBvU_n5oRuqV58QHg_qJt3Gfyt';
const COMPOSIO_BASE = 'https://backend.composio.dev/api/v1';

export default async function handler(req, res) {
  try {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.replace(/^Bearer\s+/i, '').trim();
    if (!token) {
      return res.status(401).json({ error: 'Authentication required. Guests are not allowed.' });
    }

    const userRes = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
      headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${token}` }
    });
    if (!userRes.ok) {
      return res.status(401).json({ error: 'Invalid Supabase session.' });
    }
    const user = await userRes.json();

    const composioKey = process.env.COMPOSIO_API;
    if (!composioKey) {
      return res.status(500).json({ error: 'Missing COMPOSIO_API environment variable in Vercel.' });
    }

    if (req.method === 'GET') {
      // List user's connected accounts in Composio
      const cRes = await fetch(
        `${COMPOSIO_BASE}/connectedAccounts?user_uuid=${encodeURIComponent(user.id)}`,
        { headers: { 'x-api-key': composioKey } }
      );
      const data = await cRes.json();
      return res.status(cRes.ok ? 200 : cRes.status).json(data);
    }

    if (req.method === 'POST') {
      const { action, appName, redirectUrl, connectionId } = req.body || {};

      if (action === 'connect') {
        // Look up integration / initiate OAuth connection
        const initRes = await fetch(`${COMPOSIO_BASE}/connectedAccounts`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-api-key': composioKey
          },
          body: JSON.stringify({
            integrationId: appName,
            userUuid: user.id,
            redirectUri: redirectUrl || `${req.headers.origin || ''}/connections.html`
          })
        });
        const initData = await initRes.json();

        // Record pending/active connection in Supabase para_connections
        await fetch(`${SUPABASE_URL}/rest/v1/para_connections`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            apikey: SUPABASE_KEY,
            Authorization: `Bearer ${token}`,
            Prefer: 'resolution=merge-duplicates'
          },
          body: JSON.stringify({
            user_id: user.id,
            app_name: appName,
            composio_connection_id: initData?.connectedAccountId || initData?.id || null,
            status: initData?.connectionStatus === 'ACTIVE' ? 'ACTIVE' : 'PENDING',
            metadata: initData || {}
          })
        });

        return res.status(initRes.ok ? 200 : initRes.status).json(initData);
      }

      if (action === 'disconnect' && connectionId) {
        const delRes = await fetch(`${COMPOSIO_BASE}/connectedAccounts/${encodeURIComponent(connectionId)}`, {
          method: 'DELETE',
          headers: { 'x-api-key': composioKey }
        });
        return res.status(delRes.ok ? 200 : delRes.status).json({ disconnected: delRes.ok });
      }

      return res.status(400).json({ error: 'Invalid action' });
    }

    return res.status(405).json({ error: 'Method not allowed' });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Internal server error' });
  }
}
