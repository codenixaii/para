import { handlePreflight, readJsonBody, sendError, sendJson } from '../../lib/http.js';
import { requireAuthenticatedUser } from '../../lib/supabase.js';

export default async function handler(req, res) {
  if (handlePreflight(req, res)) return;

  try {
    const { user, supabase } = await requireAuthenticatedUser(req);
    const url = new URL(req.url, 'http://localhost');
    const id = url.searchParams.get('id');

    if (req.method === 'GET') {
      const { data, error } = await supabase
        .from('para_memory')
        .select('*')
        .eq('user_id', user.id)
        .order('importance', { ascending: false })
        .order('updated_at', { ascending: false });
      if (error) throw new Error(error.message);
      return sendJson(res, 200, { memories: data || [] });
    }

    if (req.method === 'POST') {
      const body = await readJsonBody(req);
      const title = String(body.title || '').trim();
      const content = String(body.content || '').trim();
      if (!title || !content) {
        return sendError(res, 400, 'Both title and content are required.', 'BAD_REQUEST');
      }
      const { data, error } = await supabase
        .from('para_memory')
        .insert({
          user_id: user.id,
          project_id: body.project_id || null,
          category: ['preference', 'context', 'instruction', 'project', 'decision'].includes(body.category)
            ? body.category
            : 'context',
          title,
          content,
          importance: Math.min(5, Math.max(1, Number(body.importance || 3)))
        })
        .select()
        .single();
      if (error) throw new Error(error.message);
      return sendJson(res, 201, { memory: data });
    }

    if (req.method === 'DELETE') {
      const targetId = id || (await readJsonBody(req).catch(() => ({}))).id;
      if (!targetId) return sendError(res, 400, 'Memory id is required', 'BAD_REQUEST');
      const { error } = await supabase.from('para_memory').delete().eq('id', targetId).eq('user_id', user.id);
      if (error) throw new Error(error.message);
      return sendJson(res, 200, { deleted: true, id: targetId });
    }

    return sendError(res, 405, 'Method not allowed', 'METHOD_NOT_ALLOWED');
  } catch (err) {
    return sendError(res, err.status || 500, err.message, err.code || 'MEMORY_ERROR');
  }
}
