# PARA by CODENIX — Supabase Database Setup Guide

This directory contains individual SQL migration files for all 10 tables in the PARA PostgreSQL schema. Every table uses UUID primary keys, `created_at`/`updated_at` UTC timestamps, indexes, foreign key constraints, and strict Row Level Security (RLS) scoped to `auth.uid()`.

## Execution Order

Run the SQL files in your **Supabase SQL Editor** (`https://supabase.com/dashboard/project/rnlwrngfgvznndlekmrz/sql`) in the following order so foreign-key dependencies resolve cleanly:

1. `para_profiles.sql` — Creates `para_set_updated_at()`, `para_profiles`, RLS, and the `on_auth_user_created_para` trigger.
2. `para_projects.sql` — Creates `para_projects` and RLS.
3. `para_conversations.sql` — Creates `para_conversations` (references `para_projects`) and RLS.
4. `para_messages.sql` — Creates `para_messages` (references `para_conversations`) and RLS.
5. `para_memory.sql` — Creates `para_memory` (references `para_projects`) and RLS.
6. `para_integrations.sql` — Creates `para_integrations` and RLS.
7. `para_tasks.sql` — Creates `para_tasks` (references `para_projects`, `para_conversations`) and RLS.
8. `para_usage.sql` — Creates `para_usage`, RLS, and atomic quota RPCs (`para_get_daily_quota`, `para_consume_daily_quota`).
9. `para_generated_content.sql` — Creates `para_generated_content` (references `para_projects`, `para_conversations`) and RLS.
10. `para_agent_runs.sql` — Creates `para_agent_runs` (references `para_conversations`) and RLS.

## Authentication & OAuth Setup in Supabase

1. Go to **Authentication -> URL Configuration** in Supabase:
   - Set **Site URL** to your Vercel deployment URL (e.g. `https://your-para-app.vercel.app`).
   - Add **Redirect URLs**:
     - `https://your-para-app.vercel.app/auth-callback.html`
     - `https://your-para-app.vercel.app/auth.html`
     - `http://localhost:3000/auth-callback.html` (for local development)
2. (Optional) Enable **Google OAuth** under **Authentication -> Providers -> Google**.

## Atomic Daily Quota Verification

The `para_usage` table enforces **40 messages per UTC day** per user. The backend calls `para_consume_daily_quota(40)` via Supabase RPC, which performs an atomic conditional `UPDATE ... WHERE message_count < p_limit` inside PostgreSQL so concurrent requests cannot race past the 40-message limit.
