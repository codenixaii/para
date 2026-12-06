import { callNemotron, streamNemotron } from './nvidia.js';
import { getAuthorizedComposioTools, executeComposioTool } from './composio.js';

/**
 * Built-in PARA tools (operating strictly on the authenticated user's Supabase data via RLS).
 */
const INTERNAL_TOOLS = [
  {
    type: 'function',
    function: {
      name: 'para_create_task',
      description: 'Create a new task in the user\'s PARA Tasks workspace.',
      parameters: {
        type: 'object',
        properties: {
          title: { type: 'string', description: 'Short actionable task title' },
          description: { type: 'string', description: 'Optional detailed notes' },
          priority: { type: 'string', enum: ['low', 'medium', 'high', 'urgent'] },
          due_date: { type: 'string', description: 'Optional ISO 8601 date/time string' },
          project_id: { type: 'string', description: 'Optional UUID of linked project' }
        },
        required: ['title']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'para_list_tasks',
      description: 'List the user\'s tasks from PARA Tasks.',
      parameters: {
        type: 'object',
        properties: {
          status: { type: 'string', enum: ['all', 'todo', 'in_progress', 'done'] }
        }
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'para_complete_task',
      description: 'Mark a PARA task as completed by its task UUID.',
      parameters: {
        type: 'object',
        properties: {
          task_id: { type: 'string', description: 'UUID of the task to complete' }
        },
        required: ['task_id']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'para_save_memory',
      description: 'Save an important user preference, instruction, project decision, or personal context to long-term memory.',
      parameters: {
        type: 'object',
        properties: {
          category: { type: 'string', enum: ['preference', 'context', 'instruction', 'project', 'decision'] },
          title: { type: 'string', description: 'Concise memory title' },
          content: { type: 'string', description: 'Factual detail to remember' },
          importance: { type: 'integer', minimum: 1, maximum: 5 }
        },
        required: ['category', 'title', 'content']
      }
    }
  }
];

/**
 * Sensitive external actions that MUST pause for explicit user confirmation.
 */
export function requiresUserConfirmation(toolName) {
  const upper = String(toolName || '').toUpperCase();
  if (upper.startsWith('PARA_')) return false;
  return /(SEND|REPLY|FORWARD|DELETE|REMOVE|TRASH|SHARE|PERMISSION|POST_MESSAGE|CREATE_COMMENT|PUBLISH|MERGE|CLOSE_ISSUE)/i.test(
    upper
  );
}

async function executeInternalTool({ supabase, userId, conversationId, projectId }, name, args) {
  if (name === 'para_create_task') {
    const { data, error } = await supabase
      .from('para_tasks')
      .insert({
        user_id: userId,
        project_id: args.project_id || projectId || null,
        conversation_id: conversationId || null,
        title: args.title,
        description: args.description || '',
        priority: args.priority || 'medium',
        due_date: args.due_date || null,
        status: 'todo'
      })
      .select()
      .single();
    if (error) return { successful: false, error: error.message };
    return { successful: true, data };
  }

  if (name === 'para_list_tasks') {
    let query = supabase
      .from('para_tasks')
      .select('id, title, status, priority, due_date, project_id')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(20);
    if (args.status && args.status !== 'all') {
      query = query.eq('status', args.status);
    }
    const { data, error } = await query;
    if (error) return { successful: false, error: error.message };
    return { successful: true, data };
  }

  if (name === 'para_complete_task') {
    const { data, error } = await supabase
      .from('para_tasks')
      .update({ status: 'done', completed_at: new Date().toISOString() })
      .eq('id', args.task_id)
      .eq('user_id', userId)
      .select()
      .single();
    if (error) return { successful: false, error: error.message };
    return { successful: true, data };
  }

  if (name === 'para_save_memory') {
    const { data, error } = await supabase
      .from('para_memory')
      .insert({
        user_id: userId,
        project_id: projectId || null,
        category: args.category || 'context',
        title: args.title,
        content: args.content,
        importance: args.importance || 3
      })
      .select()
      .single();
    if (error) return { successful: false, error: error.message };
    return { successful: true, data };
  }

  return { successful: false, error: `Unknown internal tool: ${name}` };
}

function buildSystemPrompt({ mode, userProfile, memories, project, connectedApps }) {
  const nowUtc = new Date().toISOString();
  const memoryBlock =
    memories.length > 0
      ? memories.map((m) => `- [${m.category}] ${m.title}: ${m.content}`).join('\n')
      : 'None saved yet.';

  const projectBlock = project
    ? `Active Project: "${project.name}"\nDescription: ${project.description || 'N/A'}\nProject Context: ${project.project_context || 'N/A'}`
    : 'No specific project attached.';

  const appsBlock =
    connectedApps.length > 0
      ? `Connected external apps: ${connectedApps.join(', ')}.`
      : 'No external apps are currently connected via Composio.';

  let modeInstructions = '';
  if (mode === 'creative') {
    modeInstructions = `
CREATIVE PRODUCTION MODE IS ACTIVE:
- Produce rich, self-contained HTML/CSS/JS/SVG visual designs (landing pages, posters, social graphics, interactive UI components).
- Always wrap the complete standalone HTML document in a single \`\`\`html ... \`\`\` fenced code block so PARA's Creative Studio can render a live preview, fullscreen view, and export it.`;
  } else if (mode === 'animation') {
    modeInstructions = `
ANIMATION & MOTION STUDIO MODE IS ACTIVE:
- Produce looping, smooth CSS, SVG, or HTML5 Canvas animations & interactive visual sequences.
- Use a self-contained \`\`\`html ... \`\`\` fenced code block that supports smooth 60fps animation, responsive sizing, and clean Canvas/SVG rendering so PARA can preview, adjust speed, pause/loop, and record WebM video when using Canvas.
- Clearly distinguish HTML/CSS/Canvas animations from pre-rendered video files.`;
  }

  return `You are PARA, an advanced personal AI agent developed by CODENIX ("Your Intelligence. Your World.").
Current UTC time: ${nowUtc}
User: ${userProfile?.full_name || userProfile?.email || 'Authenticated User'}
Preferred style: ${userProfile?.agent_persona || 'balanced'}

Core Agent Principles:
1. You are a capable problem-solving agent, not a generic chatbot. Break complex requests into clear steps.
2. NEVER pretend an external action succeeded if its tool call failed or was not executed. Report failures and missing connections honestly.
3. For sensitive external actions (sending emails, deleting files, sharing documents, posting messages), request user confirmation before execution.
4. Keep short-term conversation context distinct from long-term user memory.
5. ${appsBlock}
${modeInstructions}

${projectBlock}

User Long-Term Memory:
${memoryBlock}`;
}

/**
 * Executes PARA's 7-stage Agent Loop and streams the final response over SSE.
 */
export async function runParaAgent({
  supabase,
  user,
  conversationId,
  projectId,
  mode = 'agent',
  historyMessages,
  userMessageContent,
  emit,
  abortSignal
}) {
  const startedAt = Date.now();
  const toolsUsed = [];

  // Stage 1: User Request Understanding
  emit('stage', {
    stage: 1,
    key: 'understanding',
    label: 'Understanding Request',
    status: 'active',
    detail: `Analyzing intent in ${mode} mode`
  });

  const [{ data: profile }, { data: memories }, projectRes, composioDiscovery] = await Promise.all([
    supabase.from('para_profiles').select('*').eq('id', user.id).maybeSingle(),
    supabase
      .from('para_memory')
      .select('category, title, content, importance')
      .eq('user_id', user.id)
      .eq('is_active', true)
      .order('importance', { ascending: false })
      .limit(15),
    projectId
      ? supabase.from('para_projects').select('*').eq('id', projectId).eq('user_id', user.id).maybeSingle()
      : Promise.resolve({ data: null }),
    getAuthorizedComposioTools(supabase, user.id)
  ]);

  const project = projectRes?.data || null;
  const allTools = [...INTERNAL_TOOLS, ...(composioDiscovery.tools || [])];

  // Create para_agent_runs audit record
  const { data: runRow } = await supabase
    .from('para_agent_runs')
    .insert({
      user_id: user.id,
      conversation_id: conversationId,
      status: 'running',
      plan: ['Understand request', 'Discover tools', 'Reason & execute', 'Synthesize response']
    })
    .select()
    .single();

  // Stage 2 & 3: Task Planning & Tool Discovery
  emit('stage', {
    stage: 2,
    key: 'planning',
    label: 'Task Planning',
    status: 'completed',
    detail: `Prepared context (${(memories || []).length} memories${project ? `, project "${project.name}"` : ''})`
  });

  emit('stage', {
    stage: 3,
    key: 'discovery',
    label: 'Tool Discovery',
    status: 'completed',
    detail: `${allTools.length} tools available (${composioDiscovery.connectedApps.length} connected apps)`
  });

  const systemPrompt = buildSystemPrompt({
    mode,
    userProfile: profile,
    memories: memories || [],
    project,
    connectedApps: composioDiscovery.connectedApps
  });

  const messages = [
    { role: 'system', content: systemPrompt },
    ...historyMessages.map((m) => ({ role: m.role, content: m.content })),
    { role: 'user', content: userMessageContent }
  ];

  // Stage 4, 5, 6: Tool Selection, Execution & Result Analysis loop (only in agent mode with tools)
  const maxToolRounds = mode === 'agent' && allTools.length > 0 ? 4 : 0;

  for (let round = 0; round < maxToolRounds; round++) {
    emit('stage', {
      stage: 4,
      key: 'selection',
      label: 'Tool Selection',
      status: 'active',
      detail: 'Evaluating whether external or workspace tools are needed'
    });

    const assistantMsg = await callNemotron({
      messages,
      tools: allTools,
      toolChoice: 'auto',
      temperature: 0.4,
      maxTokens: 2048,
      reasoningEffort: 'medium'
    });

    const toolCalls = assistantMsg?.tool_calls;
    if (!toolCalls || toolCalls.length === 0) {
      // No tool needed; proceed to streaming final response!
      emit('stage', {
        stage: 4,
        key: 'selection',
        label: 'Tool Selection',
        status: 'completed',
        detail: 'Direct reasoning selected'
      });
      break;
    }

    messages.push({
      role: 'assistant',
      content: assistantMsg.content || '',
      tool_calls: toolCalls
    });

    for (const tc of toolCalls) {
      const fnName = tc.function?.name;
      let fnArgs = {};
      try {
        fnArgs = tc.function?.arguments ? JSON.parse(tc.function.arguments) : {};
      } catch {
        fnArgs = {};
      }

      // Confirmation gate for sensitive external actions
      if (requiresUserConfirmation(fnName)) {
        const pendingPayload = {
          tool_call_id: tc.id,
          tool_name: fnName,
          arguments: fnArgs,
          messages_snapshot: messages
        };

        if (runRow?.id) {
          await supabase
            .from('para_agent_runs')
            .update({
              status: 'awaiting_confirmation',
              tools_used: toolsUsed,
              pending_confirmation: pendingPayload
            })
            .eq('id', runRow.id);
        }

        emit('confirmation_required', {
          run_id: runRow?.id,
          tool_name: fnName,
          arguments: fnArgs,
          summary: `PARA wants to execute "${fnName}". Please review the parameters and confirm.`
        });

        return {
          awaitingConfirmation: true,
          runId: runRow?.id,
          toolsUsed
        };
      }

      emit('stage', {
        stage: 5,
        key: 'execution',
        label: 'Tool Execution',
        status: 'active',
        detail: `Running ${fnName}`
      });

      const result = fnName.startsWith('para_')
        ? await executeInternalTool({ supabase, userId: user.id, conversationId, projectId }, fnName, fnArgs)
        : await executeComposioTool(user.id, fnName, fnArgs);

      toolsUsed.push({
        name: fnName,
        arguments: fnArgs,
        successful: result.successful,
        error: result.error || null
      });

      emit('tool_result', {
        name: fnName,
        successful: result.successful,
        error: result.error || null
      });

      messages.push({
        role: 'tool',
        tool_call_id: tc.id,
        name: fnName,
        content: JSON.stringify(result)
      });
    }

    emit('stage', {
      stage: 6,
      key: 'analysis',
      label: 'Result Analysis',
      status: 'completed',
      detail: `Analyzed ${toolCalls.length} tool output(s)`
    });
  }

  // Stage 7: Final Response Generation (Streaming)
  emit('stage', {
    stage: 7,
    key: 'responding',
    label: 'Generating Response',
    status: 'active',
    detail: 'Streaming via NVIDIA Nemotron 3 Ultra'
  });

  const finalText = await streamNemotron({
    messages,
    temperature: mode === 'agent' ? 0.6 : 0.75,
    maxTokens: 8192,
    reasoningEffort: 'medium',
    abortSignal,
    onToken: (delta) => {
      emit('token', { delta });
    }
  });

  const durationMs = Date.now() - startedAt;
  if (runRow?.id) {
    await supabase
      .from('para_agent_runs')
      .update({
        status: 'completed',
        tools_used: toolsUsed,
        duration_ms: durationMs
      })
      .eq('id', runRow.id);
  }

  emit('stage', {
    stage: 7,
    key: 'responding',
    label: 'Completed',
    status: 'completed',
    detail: `Completed in ${(durationMs / 1000).toFixed(1)}s`
  });

  return {
    awaitingConfirmation: false,
    runId: runRow?.id,
    content: finalText,
    toolsUsed,
    durationMs
  };
}
