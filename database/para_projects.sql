-- ============================================================================
-- PARA by CODENIX — Table: para_projects
-- Private user projects linking conversations, tasks, generated files, and context.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.para_projects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT DEFAULT '',
  project_context TEXT DEFAULT '',
  color_accent TEXT DEFAULT '#6D28D9',
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived', 'completed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_para_projects_user_id ON public.para_projects(user_id);
CREATE INDEX IF NOT EXISTS idx_para_projects_status ON public.para_projects(user_id, status);

DROP TRIGGER IF EXISTS trg_para_projects_updated_at ON public.para_projects;
CREATE TRIGGER trg_para_projects_updated_at
  BEFORE UPDATE ON public.para_projects
  FOR EACH ROW EXECUTE FUNCTION public.para_set_updated_at();

ALTER TABLE public.para_projects ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users manage own projects" ON public.para_projects;
CREATE POLICY "Users manage own projects"
  ON public.para_projects FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);
