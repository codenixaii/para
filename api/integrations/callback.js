import { handlePreflight, readJsonBody, sendError, sendJson } from '../../lib/http.js';
import { requireAuthenticatedUser } from '../../lib/supabase.js';
import { listUserIntegrations } from '../../lib/composio.js';

export default async function handler(req, res) {
  if (handlePreflight(req, res)) return;
  if (req.method !== 'POST') {
    return sendError(res, 405, 'Method not allowed', 'METHOD_NOT_ALLOWED');
  }

  try {
    const { user, supabase } = await requireAuthenticatedUser(req);
    const body = await readJsonBody(req);
    const appSlug = String(body.app_slug || '').toLowerCase().trim();

    const data = await listUserIntegrations(supabase, user.id);
    const matched = appSlug ? data.integrations.find((i) => i.slug === appSlug) : null;

    return sendJson(res, 200, {
      verified: Boolean(matched && matched.status === 'connected'),
      integration: matched || null,
      integrations: data.integrations
    });
  } catch (err) {
    return sendError(res, err.status || 500, err.message, err.code || 'CALLBACK_ERROR');
  }
}
