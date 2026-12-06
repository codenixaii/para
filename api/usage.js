import { handlePreflight, sendError, sendJson } from '../lib/http.js';
import { requireAuthenticatedUser } from '../lib/supabase.js';
import { getDailyQuota } from '../lib/quota.js';

export default async function handler(req, res) {
  if (handlePreflight(req, res)) return;
  if (req.method !== 'GET') {
    return sendError(res, 405, 'Method not allowed', 'METHOD_NOT_ALLOWED');
  }

  try {
    const { supabase } = await requireAuthenticatedUser(req);
    const quota = await getDailyQuota(supabase);
    return sendJson(res, 200, quota);
  } catch (err) {
    return sendError(res, err.status || 500, err.message, err.code || 'USAGE_ERROR');
  }
}
