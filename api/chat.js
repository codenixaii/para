import { handlePreflight, initSse, readJsonBody, sendError, writeSseEvent } from '../lib/http.js';
import { requireAuthenticatedUser } from '../lib/supabase.js';
import { consumeDailyQuota } from '../lib/quota.js';
import { runParaAgent } from '../lib/agent.js';

function extractHtmlBlock(markdown) {
  const match = /```html\s*([\s\S]*?)```/i.exec(markdown || '');
  return match ? match[1].trim() : null;
}

export default async function handler(req, res) {
  if (handlePreflight(req, res)) return;
  if (req.method !== 'POST') {
    return sendError(res, 405, 'Method not allowed', 'METHOD_NOT_ALLOWED');
  }

  let body;
  try {
    body = await readJsonBody(req);
  } catch (err) {
    return sendError(res, 400, err.message, 'BAD_REQUEST');
  }

  try {
    const { user, supabase } = await requireAuthenticatedUser(req);
    const messageText = String(body.message || '').trim();
    if (!messageText) {
      return sendError(res, 400, 'Message cannot be empty.', 'EMPTY_MESSAGE');
    }

    const mode = ['agent', 'creative', 'animation'].includes(body.mode) ? body.mode : 'agent';
    const projectId = body.project_id || null;
    let conversationId = body.conversation_id || null;

    // 1. Atomic UTC daily quota check & increment (40 messages/day)
    const quota = await consumeDailyQuota(supabase);
    if (!quota.allowed) {
      return sendError(
        res,
        429,
        `You have reached your daily limit of ${quota.daily_limit} messages. Your quota resets at 00:00 UTC.`,
        'DAILY_QUOTA_EXCEEDED',
        { quota }
      );
    }

    // 2. Ensure conversation exists or create a new one
    if (!conversationId) {
      const title = messageText.slice(0, 60) + (messageText.length > 60 ? '...' : '');
      const { data: conv, error: convErr } = await supabase
        .from('para_conversations')
        .insert({
          user_id: user.id,
          project_id: projectId,
          title,
          mode
        })
        .select()
        .single();
      if (convErr) throw new Error(convErr.message);
      conversationId = conv.id;
    } else {
      await supabase
        .from('para_conversations')
        .update({ last_message_at: new Date().toISOString(), mode })
        .eq('id', conversationId)
        .eq('user_id', user.id);
    }

    // 3. Persist user message
    const { data: userMsgRow, error: userMsgErr } = await supabase
      .from('para_messages')
      .insert({
        conversation_id: conversationId,
        user_id: user.id,
        role: 'user',
        content: messageText,
        metadata: {
          mode,
          attachments: Array.isArray(body.attachments) ? body.attachments : []
        }
      })
      .select()
      .single();

    if (userMsgErr) throw new Error(userMsgErr.message);

    // 4. Load recent short-term conversation history (excluding the just-inserted message)
    const { data: recentRows } = await supabase
      .from('para_messages')
      .select('id, role, content')
      .eq('conversation_id', conversationId)
      .eq('user_id', user.id)
      .neq('id', userMsgRow.id)
      .in('role', ['user', 'assistant'])
      .order('created_at', { ascending: true })
      .limit(24);

    // 5. Start SSE stream
    initSse(res, req);
    const clientAbort = new AbortController();
    req.on('close', () => clientAbort.abort());

    writeSseEvent(res, 'init', {
      conversation_id: conversationId,
      user_message_id: userMsgRow.id,
      quota
    });

    const attachmentContext =
      Array.isArray(body.attachments) && body.attachments.length > 0
        ? `\n\n[Attached Files Context]:\n${body.attachments
            .map((a) => `--- ${a.name} (${a.type || 'text'}) ---\n${String(a.content || '').slice(0, 6000)}`)
            .join('\n')}`
        : '';

    const result = await runParaAgent({
      supabase,
      user,
      conversationId,
      projectId,
      mode,
      historyMessages: recentRows || [],
      userMessageContent: messageText + attachmentContext,
      abortSignal: clientAbort.signal,
      emit: (event, payload) => writeSseEvent(res, event, payload)
    });

    if (result.awaitingConfirmation) {
      writeSseEvent(res, 'done', {
        conversation_id: conversationId,
        awaiting_confirmation: true,
        run_id: result.runId,
        quota
      });
      return res.end();
    }

    // 6. Persist assistant response
    const { data: assistantMsgRow } = await supabase
      .from('para_messages')
      .insert({
        conversation_id: conversationId,
        user_id: user.id,
        role: 'assistant',
        content: result.content,
        metadata: {
          mode,
          run_id: result.runId,
          tools_used: result.toolsUsed,
          duration_ms: result.durationMs
        }
      })
      .select()
      .single();

    // 7. Auto-save generated HTML/animation artifact if in creative/animation mode
    let savedArtifact = null;
    if (mode === 'creative' || mode === 'animation') {
      const htmlCode = extractHtmlBlock(result.content);
      if (htmlCode) {
        const { data: art } = await supabase
          .from('para_generated_content')
          .insert({
            user_id: user.id,
            project_id: projectId,
            conversation_id: conversationId,
            title: messageText.slice(0, 80),
            content_type: mode === 'animation' ? 'animation_scene' : 'html_design',
            html_code: htmlCode
          })
          .select()
          .single();
        savedArtifact = art || null;
      }
    }

    writeSseEvent(res, 'done', {
      conversation_id: conversationId,
      assistant_message_id: assistantMsgRow?.id || null,
      artifact: savedArtifact,
      tools_used: result.toolsUsed,
      quota
    });
    return res.end();
  } catch (err) {
    if (!res.headersSent) {
      return sendError(res, err.status || 500, err.message, err.code || 'CHAT_ERROR');
    }
    writeSseEvent(res, 'error', { message: err.message || 'Stream error' });
    return res.end();
  }
}
