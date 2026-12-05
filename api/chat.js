// Vercel Serverless Function: /api/chat
// Uses NVIDIA_API (nvidia/nemotron-3-ultra-550b-a55b with enable_thinking), Supabase Auth & 40/day UTC 00:00 limit

const SUPABASE_URL = 'https://rnlwrngfgvznndlekmrz.supabase.co';
const SUPABASE_KEY = 'sb_publishable_mtI0_ZBvU_n5oRuqV58QHg_qJt3Gfyt';
const NVIDIA_ENDPOINT = 'https://integrate.api.nvidia.com/v1/chat/completions';
const NEMOTRON_MODEL = 'nvidia/nemotron-3-ultra-550b-a55b';

const SYSTEM_PROMPTS = {
  hard_task: `You are Para, an elite AI agent engineered for hard, multi-step, high-precision tasks (systems architecture, mathematics, debugging, research synthesis, and automation).
Think deeply, verify edge cases, and deliver complete, production-grade answers.
If the user asks for an HTML image design, output a fenced \`\`\`html-image block containing a complete, self-contained HTML+CSS+SVG document.
If the user asks for a looping video animation, output a fenced \`\`\`html-video block containing a complete, self-contained HTML+CSS+JS document with a seamless infinite loop.`,

  html_image: `You are Para's HTML Image Designer. Create stunning visual graphics, posters, UI cards, or diagrams using pure HTML, CSS, and inline SVG.
Always return a brief 1-2 sentence design note followed by a single fenced \`\`\`html-image code block containing a complete, self-contained HTML document.`,

  loop_video: `You are Para's Looping Video Animator. Create seamless, endlessly repeating motion-graphics videos using HTML, CSS, and JavaScript (<canvas> or SVG + requestAnimationFrame / CSS @keyframes).
Always return a brief 1-2 sentence motion breakdown followed by a single fenced \`\`\`html-video code block containing a complete, self-contained HTML+CSS+JS document.`,

  composio_agent: `You are Para's Composio Action Agent. Help the user orchestrate workflows across their linked Composio accounts (Facebook, Figma, Gmail, Google Calendar, Google Drive, Google Meet, Google Sheets, Google Tasks, Netlify MCP, Notion, WhatsApp, YouTube).`
};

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

    // 1. Verify Supabase user JWT
    const userRes = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
      headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${token}` }
    });
    if (!userRes.ok) {
      return res.status(401).json({ error: 'Invalid or expired session. Please sign in again.' });
    }
    const user = await userRes.json();

    // 2. Enforce 40 messages/day limit resetting at 00:00 Greenwich (UTC) if RPC exists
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

    const { messages = [], mode = 'hard_task', connectedApps = [] } = req.body || {};
    const nvidiaKey = process.env.NVIDIA_API;
    if (!nvidiaKey) {
      return res.status(500).json({
        error: 'Missing NVIDIA_API environment variable in Vercel.',
        quota
      });
    }

    const systemPrompt =
      (SYSTEM_PROMPTS[mode] || SYSTEM_PROMPTS.hard_task) +
      (connectedApps.length ? `\nUser connected Composio apps: ${connectedApps.join(', ')}.` : '');

    // 3. Call NVIDIA Nemotron Ultra 3 (nvidia/nemotron-3-ultra-550b-a55b)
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
    const reply = msg.content || '';
    const reasoning = msg.reasoning_content || '';

    return res.status(200).json({
      reply,
      reasoning,
      model: NEMOTRON_MODEL,
      quota
    });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Internal server error' });
  }
}
