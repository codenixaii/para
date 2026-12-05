// Vercel Serverless Function: /api/chat
// Uses NVIDIA_API (NVIDIA Nemotron Ultra 3), Supabase Auth & 40/day UTC 00:00 limit, and COMPOSIO_API

const SUPABASE_URL = 'https://rnlwrngfgvznndlekmrz.supabase.co';
const SUPABASE_KEY = 'sb_publishable_mtI0_ZBvU_n5oRuqV58QHg_qJt3Gfyt';
const NVIDIA_ENDPOINT = 'https://integrate.api.nvidia.com/v1/chat/completions';
const NEMOTRON_MODEL = 'nvidia/llama-3.1-nemotron-ultra-253b-v1';

const SYSTEM_PROMPTS = {
  hard_task: `You are Para, an elite AI agent engineered for hard, multi-step, high-precision tasks (systems architecture, mathematics, debugging, research synthesis, and automation).
Think deeply, verify edge cases, and deliver complete, production-grade answers.
If the user asks for an HTML image design, output a fenced \`\`\`html-image block containing a complete, self-contained HTML+CSS+SVG document (800x600 or responsive).
If the user asks for a looping video animation, output a fenced \`\`\`html-video block containing a complete, self-contained HTML+CSS+JS document with a seamless infinite loop (using requestAnimationFrame or CSS @keyframes).`,

  html_image: `You are Para's HTML Image Designer. Your job is to create stunning, high-craft visual graphics, posters, UI cards, diagrams, or illustrations using pure HTML, CSS, and inline SVG.
Always return:
1. A brief 1-2 sentence design note.
2. A single fenced \`\`\`html-image code block containing a complete, self-contained HTML document with rich CSS gradients, typography, geometric SVG artwork, and clean composition sized cleanly inside a 800x500 artboard.`,

  loop_video: `You are Para's Looping Video Animator. Your job is to create seamless, endlessly repeating motion-graphics videos using HTML, CSS, and JavaScript (<canvas> or SVG + requestAnimationFrame / CSS @keyframes).
Rules:
- The animation MUST loop seamlessly forever without jarring jumps (e.g., t % duration with periodic sin/cos or seamless keyframe cycles).
- Always return a brief 1-2 sentence motion breakdown followed by a single fenced \`\`\`html-video code block containing a complete, self-contained HTML+CSS+JS document.`,

  composio_agent: `You are Para's Composio Action Agent. Help the user orchestrate workflows across their linked accounts (GitHub, Gmail, Slack, Notion, Google Calendar, Linear). Reference their connected apps and produce concrete action plans or payloads.`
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
      headers: {
        apikey: SUPABASE_KEY,
        Authorization: `Bearer ${token}`
      }
    });

    if (!userRes.ok) {
      return res.status(401).json({ error: 'Invalid or expired session. Please sign in again.' });
    }
    const user = await userRes.json();

    // 2. Enforce 40 messages/day limit resetting at 00:00 Greenwich (UTC) via Supabase RPC
    const rpcRes = await fetch(`${SUPABASE_URL}/rest/v1/rpc/check_and_increment_para_limit`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: SUPABASE_KEY,
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({ p_user_id: user.id })
    });

    if (!rpcRes.ok) {
      const errText = await rpcRes.text();
      return res.status(500).json({ error: 'Quota check failed', details: errText });
    }

    const quota = await rpcRes.json();
    if (!quota.allowed) {
      return res.status(429).json({
        error: 'Daily limit of 40 messages reached. Resets at 00:00 Greenwich (UTC).',
        quota
      });
    }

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

    // 3. Call NVIDIA Nemotron Ultra 3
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
        temperature: mode === 'hard_task' ? 0.4 : 0.7,
        top_p: 0.95,
        max_tokens: 4096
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
    const reply = data?.choices?.[0]?.message?.content || '';

    return res.status(200).json({
      reply,
      model: NEMOTRON_MODEL,
      quota
    });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Internal server error' });
  }
}
