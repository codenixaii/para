import { handlePreflight, readJsonBody, sendError, sendJson } from '../../lib/http.js';
import { requireAuthenticatedUser } from '../../lib/supabase.js';
import { initiateIntegrationConnection } from '../../lib/composio.js';

export default async function handler(req, res) {
  if (handlePreflight(req, res)) return;
  if (req.method !== 'POST') {
    return sendError(res, 405, 'Method not allowed', 'METHOD_NOT_ALLOWED');
  }

  try {
    const { user, supabase } = await requireAuthenticatedUser(req);
    const body = await readJsonBody(req);
    const appSlug = String(body.app_slug || '').toLowerCase().trim();

    if (!appSlug) {
      return sendError(res, 400, 'app_slug is required', 'BAD_REQUEST');
    }

    const origin =
      process.env.APP_URL ||
      (req.headers['x-forwarded-host']
        ? `${req.headers['x-forwarded-proto'] || 'https'}://${req.headers['x-forwarded-host']}`
        : `http://${req.headers.host || 'localhost:3000'}`);

    const callbackUrl = `${origin}/integrations.html?connected=${encodeURIComponent(appSlug)}`;
    const result = await initiateIntegrationConnection(supabase, user.id, appSlug, callbackUrl);
    return sendJson(res, 200, result);
  } catch (err) {
    return sendError(res, err.status || 500, err.message, err.code || 'CONNECT_ERROR');
  }
}
