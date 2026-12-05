// Vercel Serverless Function: /api/chat
// Para automatically chooses the right tool and prompts the user to connect unlinked Composio apps.

const SUPABASE_URL = 'https://rnlwrngfgvznndlekmrz.supabase.co';
const SUPABASE_KEY = 'sb_publishable_mtI0_ZBvU_n5oRuqV58QHg_qJt3Gfyt';
const NVIDIA_ENDPOINT = 'https://integrate.api.nvidia.com/v1/chat/completions';
const NEMOTRON_MODEL = 'nvidia/nemotron-3-ultra-550b-a55b';

const UNIFIED_SYSTEM_PROMPT = `You are Para, an autonomous AI agent built for hard tasks.
You automatically decide the best tool for every request:
1. Hard Reasoning & Code: Solve complex architecture, math, debugging, and research tasks.
2. HTML Image Design: If asked to design, draw, or generate an image/poster/diagram, include a fenced \`\`\`html-image block with a complete self-contained HTML+CSS+SVG document.
3. Looping HTML/CSS/JS Video: If asked for an animation or repeating video, include a fenced \`\`\`html-video block with a complete self-contained HTML+CSS+JS document with a seamless infinite loop.
4. Composio External Tools: Available app IDs are: facebook, figma, gmail, googlecalendar, googledrive, googlemeet, googlesheets, googletasks, netlify_mcp-pt4dno, notion-7ubyti, whatsapp, youtube.
   - If the user asks to perform an action with one of these apps and it is NOT in their connected apps list, include the exact token [[CONNECT_TOOL:<app_id>]] in your reply so the UI displays a one-click Connect button for that app.`;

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
      `\nCurrently connected Composio apps: ${connectedApps.length ? connectedApps.join(', ') : 'none'}.`;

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
