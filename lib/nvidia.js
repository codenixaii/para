const NVIDIA_ENDPOINT = 'https://integrate.api.nvidia.com/v1/chat/completions';
export const NVIDIA_MODEL = 'nvidia/nemotron-3-ultra-550b-a55b';
const DEFAULT_TIMEOUT_MS = 48000;

function getNvidiaApiKey() {
  const key = process.env.NVIDIA_API;
  if (!key) {
    const err = new Error('Server configuration error: NVIDIA_API environment variable is not set.');
    err.status = 500;
    err.code = 'MISSING_NVIDIA_API';
    throw err;
  }
  return key;
}

/**
 * Non-streaming completion call to NVIDIA Nemotron 3 Ultra (supports function/tool calling).
 */
export async function callNemotron({
  messages,
  tools = undefined,
  toolChoice = 'auto',
  temperature = 0.6,
  maxTokens = 4096,
  reasoningEffort = 'medium',
  timeoutMs = DEFAULT_TIMEOUT_MS
}) {
  const apiKey = getNvidiaApiKey();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  const payload = {
    model: NVIDIA_MODEL,
    messages,
    temperature,
    top_p: 0.95,
    max_tokens: maxTokens,
    stream: false,
    chat_template_kwargs: {
      reasoning_effort: reasoningEffort
    }
  };

  if (Array.isArray(tools) && tools.length > 0) {
    payload.tools = tools;
    payload.tool_choice = toolChoice;
  }

  try {
    const response = await fetch(NVIDIA_ENDPOINT, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(payload),
      signal: controller.signal
    });

    if (!response.ok) {
      const text = await response.text().catch(() => '');
      const err = new Error(`NVIDIA API error (${response.status}): ${text.slice(0, 300) || response.statusText}`);
      err.status = response.status >= 500 ? 502 : response.status;
      err.code = 'NVIDIA_API_ERROR';
      throw err;
    }

    const data = await response.json();
    const choice = data?.choices?.[0];
    if (!choice?.message) {
      throw new Error('NVIDIA API returned an empty completion.');
    }
    return choice.message;
  } catch (err) {
    if (err.name === 'AbortError') {
      const timeoutErr = new Error('NVIDIA Nemotron request timed out. Please try again.');
      timeoutErr.status = 504;
      timeoutErr.code = 'NVIDIA_TIMEOUT';
      throw timeoutErr;
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Streaming SSE completion call to NVIDIA Nemotron 3 Ultra.
 * Calls `onToken(deltaText)` as chunks arrive and returns the full assembled text.
 */
export async function streamNemotron({
  messages,
  temperature = 0.65,
  maxTokens = 8192,
  reasoningEffort = 'medium',
  timeoutMs = DEFAULT_TIMEOUT_MS,
  onToken,
  abortSignal
}) {
  const apiKey = getNvidiaApiKey();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  if (abortSignal) {
    if (abortSignal.aborted) controller.abort();
    else abortSignal.addEventListener('abort', () => controller.abort(), { once: true });
  }

  const payload = {
    model: NVIDIA_MODEL,
    messages,
    temperature,
    top_p: 0.95,
    max_tokens: maxTokens,
    stream: true,
    chat_template_kwargs: {
      reasoning_effort: reasoningEffort
    }
  };

  let fullText = '';

  try {
    const response = await fetch(NVIDIA_ENDPOINT, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        Accept: 'text/event-stream'
      },
      body: JSON.stringify(payload),
      signal: controller.signal
    });

    if (!response.ok) {
      const text = await response.text().catch(() => '');
      const err = new Error(`NVIDIA streaming error (${response.status}): ${text.slice(0, 300) || response.statusText}`);
      err.status = response.status >= 500 ? 502 : response.status;
      err.code = 'NVIDIA_API_ERROR';
      throw err;
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let buffer = '';

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() || '';

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || !trimmed.startsWith('data:')) continue;
        const payloadStr = trimmed.slice(5).trim();
        if (payloadStr === '[DONE]') {
          return fullText;
        }
        try {
          const parsed = JSON.parse(payloadStr);
          const delta = parsed?.choices?.[0]?.delta?.content;
          if (typeof delta === 'string' && delta.length > 0) {
            fullText += delta;
            if (onToken) await onToken(delta);
          }
        } catch {
          // Ignore partial or keepalive chunks
        }
      }
    }

    return fullText;
  } catch (err) {
    if (err.name === 'AbortError') {
      const timeoutErr = new Error('NVIDIA Nemotron stream timed out or was cancelled.');
      timeoutErr.status = 504;
      timeoutErr.code = 'NVIDIA_TIMEOUT';
      throw timeoutErr;
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}
