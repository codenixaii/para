# PARA — Advanced Personal AI Agent by CODENIX

**Tagline:** *Your Intelligence. Your World.*

PARA is a production-oriented personal AI agent workspace powered by **NVIDIA Nemotron 3 Ultra** (`nvidia/nemotron-3-ultra-550b-a55b`), **Supabase** (Auth, PostgreSQL, Row Level Security, atomic UTC daily quota), **Composio** (per-user OAuth connected apps and dynamic tool execution), and **Vercel Serverless Functions**.

## Project Structure

- `api/` — Vercel Serverless REST & SSE endpoints (`/api/chat`, `/api/agent/confirm`, `/api/usage`, `/api/integrations/*`, `/api/conversations`, `/api/memory`, `/api/projects`, `/api/tasks`, `/api/library`, `/api/health`)
- `lib/` — Server-side modules (`nvidia.js`, `composio.js`, `agent.js`, `quota.js`, `supabase.js`, `http.js`)
- `database/` — Individual SQL migration files (`para_*.sql`) with RLS & setup guide (`00_setup_guide.md`)
- `public/` — Static HTML5, CSS3, and Vanilla ES Module frontend (`index.html`, `auth.html`, `auth-callback.html`, `chat.html`, `integrations.html`, `projects.html`, `tasks.html`, `library.html`, `settings.html`, `profile.html`)

## Setup & Deployment

1. **Supabase**: Run all SQL files in `database/` in order (see `database/00_setup_guide.md`).
2. **Environment Variables (Vercel)**:
   - `NVIDIA_API` — NVIDIA API key (server-side only)
   - `COMPOSIO_API` — Composio API key (server-side only)
   - `SUPABASE_URL` — `https://rnlwrngfgvznndlekmrz.supabase.co`
   - `SUPABASE_PUBLISHABLE_KEY` — `sb_publishable_mtI0_ZBvU-n5oRuqV58QHg_qJt3Gfyt`
   - `APP_URL` — Your production Vercel URL
3. **Deploy**: Run `npm install` and deploy with `vercel --prod`.
