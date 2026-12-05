-- Para AI Agent — Supabase PostgreSQL Schema
-- Run this entire script in your Supabase SQL Editor:
-- https://rnlwrngfgvznndlekmrz.supabase.co

-- Enable UUID extension
create extension if not exists "pgcrypto";

-- 1. para_profiles: User profiles + 40 messages/day quota resetting at 00:00 Greenwich (UTC)
create table if not exists public.para_profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  display_name text,
  daily_message_count integer not null default 0,
  last_reset_utc_date date not null default ((now() at time zone 'UTC')::date),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. para_conversations: Chat sessions
create table if not exists public.para_conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null default 'New Hard Task',
  mode text not null default 'hard_task' check (mode in ('hard_task', 'html_image', 'loop_video', 'composio_agent')),
  model text not null default 'nvidia/llama-3.1-nemotron-ultra-253b-v1',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3. para_messages: Individual chat messages
create table if not exists public.para_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.para_conversations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('user', 'assistant', 'system')),
  content text not null,
  artifact_type text check (artifact_type in ('none', 'html_image', 'loop_video')),
  artifact_code text,
  created_at timestamptz not null default now()
);

-- 4. para_artifacts: Saved HTML Images & Looping HTML/CSS/JS Videos
create table if not exists public.para_artifacts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  conversation_id uuid references public.para_conversations(id) on delete set null,
  title text not null,
  kind text not null check (kind in ('html_image', 'loop_video')),
  html_code text not null default '',
  css_code text not null default '',
  js_code text not null default '',
  loop_duration_ms integer default 4000,
  created_at timestamptz not null default now()
);

-- 5. para_connections: Composio linked user accounts
create table if not exists public.para_connections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  app_name text not null,
  composio_connection_id text,
  status text not null default 'PENDING' check (status in ('ACTIVE', 'PENDING', 'DISCONNECTED', 'FAILED')),
  metadata jsonb not null default '{}'::jsonb,
  connected_at timestamptz not null default now(),
  unique (user_id, app_name)
);

-- 6. para_usage_logs: Daily usage tracking per user (UTC / Greenwich date)
create table if not exists public.para_usage_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  utc_date date not null default ((now() at time zone 'UTC')::date),
  message_count integer not null default 0,
  updated_at timestamptz not null default now(),
  unique (user_id, utc_date)
);

-- Indexes
create index if not exists idx_para_conversations_user on public.para_conversations(user_id, updated_at desc);
create index if not exists idx_para_messages_conv on public.para_messages(conversation_id, created_at asc);
create index if not exists idx_para_artifacts_user on public.para_artifacts(user_id, created_at desc);
create index if not exists idx_para_connections_user on public.para_connections(user_id);
create index if not exists idx_para_usage_user_date on public.para_usage_logs(user_id, utc_date);

-- Row Level Security (RLS): Guests are strictly blocked; users only see/edit their own rows
alter table public.para_profiles enable row level security;
alter table public.para_conversations enable row level security;
alter table public.para_messages enable row level security;
alter table public.para_artifacts enable row level security;
alter table public.para_connections enable row level security;
alter table public.para_usage_logs enable row level security;

create policy "Users own para_profiles" on public.para_profiles
  for all using (auth.uid() = id) with check (auth.uid() = id);

create policy "Users own para_conversations" on public.para_conversations
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "Users own para_messages" on public.para_messages
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "Users own para_artifacts" on public.para_artifacts
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "Users own para_connections" on public.para_connections
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "Users own para_usage_logs" on public.para_usage_logs
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Auto-create para_profiles row when a new user signs up
create or replace function public.handle_para_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.para_profiles (id, email, display_name)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data->>'display_name', split_part(coalesce(new.email, 'user'), '@', 1))
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created_para on auth.users;
create trigger on_auth_user_created_para
  after insert on auth.users
  for each row execute procedure public.handle_para_new_user();

-- Atomic 40 messages/day rate-limiter resetting at 00:00 Greenwich (UTC)
create or replace function public.check_and_increment_para_limit(p_user_id uuid)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  v_today date := (now() at time zone 'UTC')::date;
  v_count integer;
  v_limit integer := 40;
begin
  if auth.uid() is null or auth.uid() <> p_user_id then
    return jsonb_build_object('allowed', false, 'error', 'Unauthorized: guests not allowed');
  end if;

  insert into public.para_profiles (id, email, daily_message_count, last_reset_utc_date)
  select id, coalesce(email, ''), 0, v_today from auth.users where id = p_user_id
  on conflict (id) do nothing;

  update public.para_profiles
  set
    daily_message_count = case when last_reset_utc_date < v_today then 0 else daily_message_count end,
    last_reset_utc_date = v_today,
    updated_at = now()
  where id = p_user_id
  returning daily_message_count into v_count;

  if v_count >= v_limit then
    return jsonb_build_object(
      'allowed', false,
      'used', v_count,
      'limit', v_limit,
      'remaining', 0,
      'utc_date', v_today,
      'resets_at_utc', ((v_today + 1)::timestamp at time zone 'UTC')
    );
  end if;

  update public.para_profiles
  set daily_message_count = daily_message_count + 1, updated_at = now()
  where id = p_user_id
  returning daily_message_count into v_count;

  insert into public.para_usage_logs (user_id, utc_date, message_count, updated_at)
  values (p_user_id, v_today, v_count, now())
  on conflict (user_id, utc_date) do update
    set message_count = excluded.message_count, updated_at = now();

  return jsonb_build_object(
    'allowed', true,
    'used', v_count,
    'limit', v_limit,
    'remaining', greatest(0, v_limit - v_count),
    'utc_date', v_today,
    'resets_at_utc', ((v_today + 1)::timestamp at time zone 'UTC')
  );
end;
$$;
