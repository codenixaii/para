-- ============================================================================
-- PARA by CODENIX — Table: para_memory
-- Long-term persistent memory scoped strictly to the authenticated user.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.para_memory (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  project_id UUID REFERENCES public.para_projects(id) ON DELETE SET NULL,
  category TEXT NOT NULL DEFAULT 'context' CHECK (category IN ('preference', 'context', 'instruction', 'project', 'decision')),
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  importance SMALLINT NOT NULL DEFAULT 3 CHECK (importance BETWEEN 1 AND 5),
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_para_memory_user_active ON public.para_memory(user_id, is_active, importance DESC);
CREATE INDEX IF NOT EXISTS idx_para_memory_category ON public.para_memory(user_id, category);

DROP TRIGGER IF EXISTS trg_para_memory_updated_at ON public.para_memory;
CREATE TRIGGER trg_para_memory_updated_at
  BEFORE UPDATE ON public.para_memory
  FOR EACH ROW EXECUTE FUNCTION public.para_set_updated_at();

ALTER TABLE public.para_memory ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users manage own memories" ON public.para_memory;
CREATE POLICY "Users manage own memories"
  ON public.para_memory FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);
