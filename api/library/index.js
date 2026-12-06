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
        .from('para_generated_content')
        .select('*, para_projects(id, name)')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false });
      if (error) throw new Error(error.message);
      return sendJson(res, 200, { items: data || [] });
    }

    if (req.method === 'POST') {
      const body = await readJsonBody(req);
      const title = String(body.title || 'Untitled Creation').trim();
      const { data, error } = await supabase
        .from('para_generated_content')
        .insert({
          user_id: user.id,
          project_id: body.project_id || null,
          conversation_id: body.conversation_id || null,
          title,
          content_type: body.content_type || 'html_design',
          html_code: String(body.html_code || ''),
          css_code: String(body.css_code || ''),
          js_code: String(body.js_code || ''),
          metadata: body.metadata || {}
        })
        .select()
        .single();
      if (error) throw new Error(error.message);
      return sendJson(res, 201, { item: data });
    }

    if (req.method === 'PATCH') {
      const body = await readJsonBody(req);
      const targetId = id || body.id;
      if (!targetId) return sendError(res, 400, 'Content id is required', 'BAD_REQUEST');

      const updates = {};
      if (body.title !== undefined) updates.title = String(body.title);
      if (body.html_code !== undefined) updates.html_code = String(body.html_code);
      if (body.css_code !== undefined) updates.css_code = String(body.css_code);
      if (body.js_code !== undefined) updates.js_code = String(body.js_code);
      if (body.project_id !== undefined) updates.project_id = body.project_id || null;

      const { data, error } = await supabase
        .from('para_generated_content')
        .update(updates)
        .eq('id', targetId)
        .eq('user_id', user.id)
        .select()
        .single();
      if (error) throw new Error(error.message);
      return sendJson(res, 200, { item: data });
    }

    if (req.method === 'DELETE') {
      const targetId = id || (await readJsonBody(req).catch(() => ({}))).id;
      if (!targetId) return sendError(res, 400, 'Content id is required', 'BAD_REQUEST');
      const { error } = await supabase
        .from('para_generated_content')
        .delete()
        .eq('id', targetId)
        .eq('user_id', user.id);
      if (error) throw new Error(error.message);
      return sendJson(res, 200, { deleted: true, id: targetId });
    }

    return sendError(res, 405, 'Method not allowed', 'METHOD_NOT_ALLOWED');
  } catch (err) {
    return sendError(res, err.status || 500, err.message, err.code || 'LIBRARY_ERROR');
  }
}
