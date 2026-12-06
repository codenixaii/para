import { handlePreflight, readJsonBody, sendError, sendJson } from '../../lib/http.js';
import { requireAuthenticatedUser } from '../../lib/supabase.js';

export default async function handler(req, res) {
  if (handlePreflight(req, res)) return;

  try {
    const { user, supabase } = await requireAuthenticatedUser(req);
    const url = new URL(req.url, 'http://localhost');
    const id = url.searchParams.get('id');

    if (req.method === 'GET') {
      let query = supabase
        .from('para_tasks')
        .select('*, para_projects(id, name, color_accent)')
        .eq('user_id', user.id)
        .order('due_date', { ascending: true, nullsFirst: false })
        .order('created_at', { ascending: false });

      const status = url.searchParams.get('status');
      const projectId = url.searchParams.get('project_id');
      if (status && status !== 'all') query = query.eq('status', status);
      if (projectId) query = query.eq('project_id', projectId);

      const { data, error } = await query;
      if (error) throw new Error(error.message);
      return sendJson(res, 200, { tasks: data || [] });
    }

    if (req.method === 'POST') {
      const body = await readJsonBody(req);
      const title = String(body.title || '').trim();
      if (!title) return sendError(res, 400, 'Task title is required', 'BAD_REQUEST');

      const { data, error } = await supabase
        .from('para_tasks')
        .insert({
          user_id: user.id,
          project_id: body.project_id || null,
          title,
          description: String(body.description || ''),
          priority: ['low', 'medium', 'high', 'urgent'].includes(body.priority) ? body.priority : 'medium',
          status: ['todo', 'in_progress', 'done'].includes(body.status) ? body.status : 'todo',
          due_date: body.due_date || null
        })
        .select('*, para_projects(id, name, color_accent)')
        .single();
      if (error) throw new Error(error.message);
      return sendJson(res, 201, { task: data });
    }

    if (req.method === 'PATCH') {
      const body = await readJsonBody(req);
      const targetId = id || body.id;
      if (!targetId) return sendError(res, 400, 'Task id is required', 'BAD_REQUEST');

      const updates = {};
      if (body.title !== undefined) updates.title = String(body.title).trim();
      if (body.description !== undefined) updates.description = String(body.description);
      if (body.priority !== undefined) updates.priority = body.priority;
      if (body.project_id !== undefined) updates.project_id = body.project_id || null;
      if (body.due_date !== undefined) updates.due_date = body.due_date || null;
      if (body.status !== undefined) {
        updates.status = body.status;
        updates.completed_at = body.status === 'done' ? new Date().toISOString() : null;
      }

      const { data, error } = await supabase
        .from('para_tasks')
        .update(updates)
        .eq('id', targetId)
        .eq('user_id', user.id)
        .select('*, para_projects(id, name, color_accent)')
        .single();
      if (error) throw new Error(error.message);
      return sendJson(res, 200, { task: data });
    }

    if (req.method === 'DELETE') {
      const targetId = id || (await readJsonBody(req).catch(() => ({}))).id;
      if (!targetId) return sendError(res, 400, 'Task id is required', 'BAD_REQUEST');
      const { error } = await supabase.from('para_tasks').delete().eq('id', targetId).eq('user_id', user.id);
      if (error) throw new Error(error.message);
      return sendJson(res, 200, { deleted: true, id: targetId });
    }

    return sendError(res, 405, 'Method not allowed', 'METHOD_NOT_ALLOWED');
  } catch (err) {
    return sendError(res, err.status || 500, err.message, err.code || 'TASKS_ERROR');
  }
}
