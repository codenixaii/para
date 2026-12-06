import { handlePreflight, sendError, sendJson } from '../../lib/http.js';
import { requireAuthenticatedUser } from '../../lib/supabase.js';
import { listUserIntegrations } from '../../lib/composio.js';

export default async function handler(req, res) {
  if (handlePreflight(req, res)) return;
  if (req.method !== 'GET') {
    return sendError(res, 405, 'Method not allowed', 'METHOD_NOT_ALLOWED');
  }

  try {
    const { user, supabase } = await requireAuthenticatedUser(req);
    const data = await listUserIntegrations(supabase, user.id);
    return sendJson(res, 200, data);
  } catch (err) {
    return sendError(res, err.status || 500, err.message, err.code || 'INTEGRATIONS_ERROR');
  }
}
