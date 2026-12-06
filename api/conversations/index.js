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
        const [{ data: conv, error: convErr }, { data: messages, error: msgErr }] = await Promise.all([
          supabase.from('para_conversations').select('*').eq('id', id).eq('user_id', user.id).single(),
          supabase
            .from('para_messages')
            .select('*')
            .eq('conversation_id', id)
            .eq('user_id', user.id)
            .order('created_at', { ascending: true })
        ]);
        if (convErr || !conv) return sendError(res, 404, 'Conversation not found', 'NOT_FOUND');
        if (msgErr) throw new Error(msgErr.message);
        return sendJson(res, 200, { conversation: conv, messages: messages || [] });
      }

      const q = (url.searchParams.get('q') || '').trim();
      const projectId = url.searchParams.get('project_id');
      let query = supabase
        .from('para_conversations')
        .select('*')
        .eq('user_id', user.id)
        .order('last_message_at', { ascending: false })
        .limit(100);

      if (q) query = query.ilike('title', `%${q}%`);
      if (projectId) query = query.eq('project_id', projectId);

      const { data, error } = await query;
      if (error) throw new Error(error.message);
      return sendJson(res, 200, { conversations: data || [] });
    }

    if (req.method === 'POST') {
      const body = await readJsonBody(req);
      const { data, error } = await supabase
        .from('para_conversations')
        .insert({
          user_id: user.id,
          title: String(body.title || 'New Conversation').slice(0, 120),
          mode: ['agent', 'creative', 'animation'].includes(body.mode) ? body.mode : 'agent',
          project_id: body.project_id || null
        })
        .select()
        .single();
      if (error) throw new Error(error.message);
      return sendJson(res, 201, { conversation: data });
    }

    if (req.method === 'PATCH') {
      const body = await readJsonBody(req);
      const targetId = id || body.id;
      if (!targetId) return sendError(res, 400, 'Conversation id is required', 'BAD_REQUEST');

      const updates = {};
      if (body.title !== undefined) updates.title = String(body.title).slice(0, 120);
      if (body.project_id !== undefined) updates.project_id = body.project_id || null;
      if (body.is_pinned !== undefined) updates.is_pinned = Boolean(body.is_pinned);

      const { data, error } = await supabase
        .from('para_conversations')
        .update(updates)
        .eq('id', targetId)
        .eq('user_id', user.id)
        .select()
        .single();
      if (error) throw new Error(error.message);
      return sendJson(res, 200, { conversation: data });
    }

    if (req.method === 'DELETE') {
      const targetId = id || (await readJsonBody(req).catch(() => ({}))).id;
      if (!targetId) return sendError(res, 400, 'Conversation id is required', 'BAD_REQUEST');

      const { error } = await supabase
        .from('para_conversations')
        .delete()
        .eq('id', targetId)
        .eq('user_id', user.id);
      if (error) throw new Error(error.message);
      return sendJson(res, 200, { deleted: true, id: targetId });
    }

    return sendError(res, 405, 'Method not allowed', 'METHOD_NOT_ALLOWED');
  } catch (err) {
    return sendError(res, err.status || 500, err.message, err.code || 'CONVERSATIONS_ERROR');
  }
}
