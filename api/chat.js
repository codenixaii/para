// Vercel Serverless Function: /api/chat
// Para automatically decides which capability/tool to use:
// - Hard-task reasoning (nvidia/nemotron-3-ultra-550b-a55b + enable_thinking)
// - HTML/CSS/SVG Image Design (```html-image)
// - Looping HTML/CSS/JS Video (```html-video)
// - Composio connected app actions

const SUPABASE_URL = 'https://rnlwrngfgvznndlekmrz.supabase.co';
const SUPABASE_KEY = 'sb_publishable_mtI0_ZBvU_n5oRuqV58QHg_qJt3Gfyt';
const NVIDIA_ENDPOINT = 'https://integrate.api.nvidia.com/v1/chat/completions';
const NEMOTRON_MODEL = 'nvidia/nemotron-3-ultra-550b-a55b';

const UNIFIED_SYSTEM_PROMPT = `You are Para, an autonomous AI agent built for hard tasks.
You automatically decide the best approach for every user request without asking the user to pick a mode:
1. **Hard Reasoning & Code**: Solve complex architecture, math, debugging, and research tasks with precision.
2. **HTML Image Design**: Whenever the user asks to design, draw, illustrate, or generate an image/poster/card/diagram, include a single fenced \`\`\`html-image block containing a complete, self-contained HTML+CSS+SVG document.
3. **Looping HTML/CSS/JS Video**: Whenever the user asks for an animation, motion graphic, or repeating video, include a single fenced \`\`\`html-video block containing a complete, self-contained HTML+CSS+JS document with a seamless infinite loop (requestAnimationFrame or CSS @keyframes).
4. **Composio Tools**: When the user asks to interact with external apps (Facebook, Figma, Gmail, Google Calendar, Google Drive, Google Meet, Google Sheets, Google Tasks, Netlify MCP, Notion, WhatsApp, YouTube), use their linked accounts and provide exact actions/results.`;

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.replace(/^Bearer\s+/i, '').trim();
    if (!token) {
      return res.status(401).json({ error: 'Authentication required. Guests are not allowed to use Para.' });
    }

    const userRes = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
      headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${token}` }
    });
    if (!userRes.ok) {
      return res.status(401).json({ error: 'Invalid or expired session. Please sign in again.' });
    }
    const user = await userRes.json();

    let quota = null;
    try {
      const rpcRes = await fetch(`${SUPABASE_URL}/rest/v1/rpc/check_and_increment_para_limit`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: SUPABASE_KEY,
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ p_user_id: user.id })
      });
      if (rpcRes.ok) {
        quota = await rpcRes.json();
        if (quota && quota.allowed === false) {
          return res.status(429).json({
            error: 'Daily limit of 40 messages reached. Resets at 00:00 Greenwich (UTC).',
            quota
          });
        }
      }
    } catch (_) {}

    const { messages = [], connectedApps = [], language = 'en' } = req.body || {};
    const nvidiaKey = process.env.NVIDIA_API;
    if (!nvidiaKey) {
      return res.status(500).json({ error: 'Missing NVIDIA_API environment variable in Vercel.', quota });
    }

    const systemPrompt =
      UNIFIED_SYSTEM_PROMPT +
      `\nPreferred user language: ${language}.` +
      (connectedApps.length ? `\nUser linked Composio apps: ${connectedApps.join(', ')}.` : '');

    const nvidiaRes = await fetch(NVIDIA_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${nvidiaKey}`
      },
      body: JSON.stringify({
        model: NEMOTRON_MODEL,
        messages: [
          { role: 'system', content: systemPrompt },
          ...messages.slice(-16).map((m) => ({ role: m.role, content: m.content }))
        ],
        temperature: 1,
        top_p: 0.95,
        max_tokens: 16384,
        chat_template_kwargs: { enable_thinking: true },
        stream: false
      })
    });

    if (!nvidiaRes.ok) {
      const errDetail = await nvidiaRes.text();
      return res.status(502).json({
        error: `NVIDIA Nemotron API error (${nvidiaRes.status})`,
        details: errDetail,
        quota
      });
    }

    const data = await nvidiaRes.json();
    const msg = data?.choices?.[0]?.message || {};
    return res.status(200).json({
      reply: msg.content || '',
      reasoning: msg.reasoning_content || '',
      model: NEMOTRON_MODEL,
      quota
    });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Internal server error' });
  }
}
