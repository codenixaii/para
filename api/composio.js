// Vercel Serverless Function: /api/composio
// Uses COMPOSIO_API and Para0 Auth Config IDs for user account linking

const SUPABASE_URL = 'https://rnlwrngfgvznndlekmrz.supabase.co';
const SUPABASE_KEY = 'sb_publishable_mtI0_ZBvU_n5oRuqV58QHg_qJt3Gfyt';
const COMPOSIO_V3 = 'https://backend.composio.dev/api/v3';

export const COMPOSIO_AUTH_CONFIGS = {
  facebook: 'ac_05KCx_qSX2kb',
  figma: 'ac_qIaPwqWysglT',
  gmail: 'ac_EroIQKf0e24Q',
  googlecalendar: 'ac_zVqpwdZyttu8',
  googledrive: 'ac_YVEaEfv0HS7R',
  googlemeet: 'ac_9AA2Ie1YHuYY',
  googlesheets: 'ac_IK9H4aeqIHXA',
  googletasks: 'ac_aXs-vvLC5i9d',
  'netlify_mcp-pt4dno': 'ac_s-t1e1tg0iM8',
  'notion-7ubyti': 'ac_Q7b27vVrzby7',
  whatsapp: 'ac_A7nIKoVCkey8',
  youtube: 'ac_df1qzOUnk8H3'
};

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
      const cRes = await fetch(
        `${COMPOSIO_V3}/connected_accounts?user_ids=${encodeURIComponent(user.id)}`,
        { headers: { 'x-api-key': composioKey } }
      );
      const data = await cRes.json();
      return res.status(cRes.ok ? 200 : cRes.status).json(data);
    }

    if (req.method === 'POST') {
      const { action, appName, authConfigId, redirectUrl, connectionId } = req.body || {};

      if (action === 'connect') {
        const resolvedConfigId = authConfigId || COMPOSIO_AUTH_CONFIGS[appName];
        if (!resolvedConfigId) {
          return res.status(400).json({ error: `Unknown Composio toolkit: ${appName}` });
        }

        const initRes = await fetch(`${COMPOSIO_V3}/connected_accounts`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-api-key': composioKey
          },
          body: JSON.stringify({
            auth_config: { id: resolvedConfigId },
            connection: {
              user_id: user.id,
              callback_url: redirectUrl || `${req.headers.origin || ''}/connections.html`
            }
          })
        });
        const initData = await initRes.json();

        try {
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
              composio_connection_id: initData?.id || null,
              status: initData?.status === 'ACTIVE' ? 'ACTIVE' : 'PENDING',
              metadata: initData || {}
            })
          });
        } catch (_) {}

        return res.status(initRes.ok ? 200 : initRes.status).json(initData);
      }

      if (action === 'disconnect' && connectionId) {
        const delRes = await fetch(`${COMPOSIO_V3}/connected_accounts/${encodeURIComponent(connectionId)}`, {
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
