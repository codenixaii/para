import { handlePreflight, readJsonBody, sendError, sendJson } from '../../lib/http.js';
import { requireAuthenticatedUser } from '../../lib/supabase.js';

export default async function handler(req, res) {
  if (handlePreflight(req, res)) return;

  try {
    const { user, supabase } = await requireAuthenticatedUser(req);
    const url = new URL(req.url, 'http://localhost');
    const id = url.searchParams.get('id');

    if (req.method === 'GET') {
      if (id) {
        const [{ data: project, error }, { data: conversations }, { data: tasks }, { data: contents }] =
          await Promise.all([
            supabase.from('para_projects').select('*').eq('id', id).eq('user_id', user.id).single(),
            supabase
              .from('para_conversations')
              .select('id, title, mode, last_message_at')
              .eq('project_id', id)
              .eq('user_id', user.id)
              .order('last_message_at', { ascending: false }),
            supabase
              .from('para_tasks')
              .select('*')
              .eq('project_id', id)
              .eq('user_id', user.id)
              .order('created_at', { ascending: false }),
            supabase
              .from('para_generated_content')
              .select('id, title, content_type, created_at')
              .eq('project_id', id)
              .eq('user_id', user.id)
              .order('created_at', { ascending: false })
          ]);
        if (error || !project) return sendError(res, 404, 'Project not found', 'NOT_FOUND');
        return sendJson(res, 200, {
          project,
          conversations: conversations || [],
          tasks: tasks || [],
          generated_content: contents || []
        });
      }

      const { data, error } = await supabase
        .from('para_projects')
        .select('*')
        .eq('user_id', user.id)
        .order('updated_at', { ascending: false });
      if (error) throw new Error(error.message);
      return sendJson(res, 200, { projects: data || [] });
    }

    if (req.method === 'POST') {
      const body = await readJsonBody(req);
      const name = String(body.name || '').trim();
      if (!name) return sendError(res, 400, 'Project name is required', 'BAD_REQUEST');

      const { data, error } = await supabase
        .from('para_projects')
        .insert({
          user_id: user.id,
          name,
          description: String(body.description || ''),
          project_context: String(body.project_context || ''),
          color_accent: String(body.color_accent || '#6D28D9')
        })
        .select()
        .single();
      if (error) throw new Error(error.message);
      return sendJson(res, 201, { project: data });
    }

    if (req.method === 'PATCH') {
      const body = await readJsonBody(req);
      const targetId = id || body.id;
      if (!targetId) return sendError(res, 400, 'Project id is required', 'BAD_REQUEST');

      const updates = {};
      if (body.name !== undefined) updates.name = String(body.name).trim();
      if (body.description !== undefined) updates.description = String(body.description);
      if (body.project_context !== undefined) updates.project_context = String(body.project_context);
      if (body.status !== undefined) updates.status = body.status;
      if (body.color_accent !== undefined) updates.color_accent = body.color_accent;

      const { data, error } = await supabase
        .from('para_projects')
        .update(updates)
        .eq('id', targetId)
        .eq('user_id', user.id)
        .select()
        .single();
      if (error) throw new Error(error.message);
      return sendJson(res, 200, { project: data });
    }

    if (req.method === 'DELETE') {
      const targetId = id || (await readJsonBody(req).catch(() => ({}))).id;
      if (!targetId) return sendError(res, 400, 'Project id is required', 'BAD_REQUEST');
      const { error } = await supabase.from('para_projects').delete().eq('id', targetId).eq('user_id', user.id);
      if (error) throw new Error(error.message);
      return sendJson(res, 200, { deleted: true, id: targetId });
    }

    return sendError(res, 405, 'Method not allowed', 'METHOD_NOT_ALLOWED');
  } catch (err) {
    return sendError(res, err.status || 500, err.message, err.code || 'PROJECTS_ERROR');
  }
}
