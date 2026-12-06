-- ============================================================================
-- PARA by CODENIX — Table: para_profiles
-- Stores user profile, preferences, and theme settings.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Shared updated_at trigger function
CREATE OR REPLACE FUNCTION public.para_set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = timezone('utc', now());
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TABLE IF NOT EXISTS public.para_profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT,
  full_name TEXT,
  avatar_url TEXT,
  preferred_theme TEXT NOT NULL DEFAULT 'dark' CHECK (preferred_theme IN ('dark', 'light')),
  agent_persona TEXT NOT NULL DEFAULT 'balanced' CHECK (agent_persona IN ('balanced', 'concise', 'technical', 'creative')),
  timezone TEXT NOT NULL DEFAULT 'UTC',
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_para_profiles_email ON public.para_profiles(email);

DROP TRIGGER IF EXISTS trg_para_profiles_updated_at ON public.para_profiles;
CREATE TRIGGER trg_para_profiles_updated_at
  BEFORE UPDATE ON public.para_profiles
  FOR EACH ROW EXECUTE FUNCTION public.para_set_updated_at();

ALTER TABLE public.para_profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view own profile" ON public.para_profiles;
CREATE POLICY "Users can view own profile"
  ON public.para_profiles FOR SELECT
  USING (auth.uid() = id);

DROP POLICY IF EXISTS "Users can insert own profile" ON public.para_profiles;
CREATE POLICY "Users can insert own profile"
  ON public.para_profiles FOR INSERT
  WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS "Users can update own profile" ON public.para_profiles;
CREATE POLICY "Users can update own profile"
  ON public.para_profiles FOR UPDATE
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

-- Automatically provision a para_profiles row when a new auth user signs up
CREATE OR REPLACE FUNCTION public.para_handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.para_profiles (id, email, full_name, avatar_url)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'full_name', NEW.raw_user_meta_data->>'name', split_part(COALESCE(NEW.email, ''), '@', 1)),
    NEW.raw_user_meta_data->>'avatar_url'
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS on_auth_user_created_para ON auth.users;
CREATE TRIGGER on_auth_user_created_para
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.para_handle_new_user();
