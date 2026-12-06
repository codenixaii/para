import { handlePreflight, readJsonBody, sendError, sendJson } from '../../lib/http.js';
import { requireAuthenticatedUser } from '../../lib/supabase.js';
import { executeComposioTool } from '../../lib/composio.js';
import { callNemotron } from '../../lib/nvidia.js';

export default async function handler(req, res) {
  if (handlePreflight(req, res)) return;
  if (req.method !== 'POST') {
    return sendError(res, 405, 'Method not allowed', 'METHOD_NOT_ALLOWED');
  }

  try {
    const { user, supabase } = await requireAuthenticatedUser(req);
    const body = await readJsonBody(req);
    const { run_id: runId, approved } = body;

    if (!runId) {
      return sendError(res, 400, 'run_id is required', 'BAD_REQUEST');
    }

    const { data: run, error: runErr } = await supabase
      .from('para_agent_runs')
      .select('*')
      .eq('id', runId)
      .eq('user_id', user.id)
      .single();

    if (runErr || !run) {
      return sendError(res, 404, 'Agent run not found', 'NOT_FOUND');
    }

    if (run.status !== 'awaiting_confirmation' || !run.pending_confirmation) {
      return sendError(res, 409, 'This action is no longer awaiting confirmation.', 'INVALID_STATE');
    }

    const pending = run.pending_confirmation;

    if (!approved) {
      await supabase
        .from('para_agent_runs')
        .update({ status: 'cancelled', pending_confirmation: null })
        .eq('id', run.id)
        .eq('user_id', user.id);

      const cancelMsg = `Action cancelled: \`${pending.tool_name}\` was not executed.`;
      await supabase.from('para_messages').insert({
        conversation_id: run.conversation_id,
        user_id: user.id,
        role: 'assistant',
        content: cancelMsg,
        metadata: { run_id: run.id, cancelled_tool: pending.tool_name }
      });

      return sendJson(res, 200, { status: 'cancelled', message: cancelMsg });
    }

    // Execute the confirmed Composio tool
    const execResult = await executeComposioTool(user.id, pending.tool_name, pending.arguments);
    const updatedTools = [
      ...(Array.isArray(run.tools_used) ? run.tools_used : []),
      {
        name: pending.tool_name,
        arguments: pending.arguments,
        successful: execResult.successful,
        error: execResult.error || null,
        confirmed_by_user: true
      }
    ];

    const messages = [
      ...(pending.messages_snapshot || []),
      {
        role: 'tool',
        tool_call_id: pending.tool_call_id,
        name: pending.tool_name,
        content: JSON.stringify(execResult)
      }
    ];

    const finalMsg = await callNemotron({
      messages,
      temperature: 0.5,
      maxTokens: 2048,
      reasoningEffort: 'medium'
    });

    const responseText =
      finalMsg.content ||
      (execResult.successful
        ? `Executed \`${pending.tool_name}\` successfully.`
        : `Failed to execute \`${pending.tool_name}\`: ${execResult.error}`);

    await supabase
      .from('para_agent_runs')
      .update({
        status: execResult.successful ? 'completed' : 'failed',
        tools_used: updatedTools,
        pending_confirmation: null,
        error_message: execResult.error || null
      })
      .eq('id', run.id)
      .eq('user_id', user.id);

    const { data: savedMsg } = await supabase
      .from('para_messages')
      .insert({
        conversation_id: run.conversation_id,
        user_id: user.id,
        role: 'assistant',
        content: responseText,
        metadata: {
          run_id: run.id,
          tools_used: updatedTools
        }
      })
      .select()
      .single();

    return sendJson(res, 200, {
      status: execResult.successful ? 'completed' : 'failed',
      tool_result: execResult,
      message: responseText,
      assistant_message_id: savedMsg?.id || null
    });
  } catch (err) {
    return sendError(res, err.status || 500, err.message, err.code || 'CONFIRM_ERROR');
  }
}
