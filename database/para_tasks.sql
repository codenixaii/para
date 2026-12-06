-- ============================================================================
-- PARA by CODENIX — Table: para_tasks
-- User tasks with due dates, priorities, statuses, and optional project links.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.para_tasks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  project_id UUID REFERENCES public.para_projects(id) ON DELETE SET NULL,
  conversation_id UUID REFERENCES public.para_conversations(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  description TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'todo' CHECK (status IN ('todo', 'in_progress', 'done')),
  priority TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high', 'urgent')),
  due_date TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_para_tasks_user_status ON public.para_tasks(user_id, status, due_date ASC NULLS LAST);
CREATE INDEX IF NOT EXISTS idx_para_tasks_project ON public.para_tasks(project_id);

DROP TRIGGER IF EXISTS trg_para_tasks_updated_at ON public.para_tasks;
CREATE TRIGGER trg_para_tasks_updated_at
  BEFORE UPDATE ON public.para_tasks
  FOR EACH ROW EXECUTE FUNCTION public.para_set_updated_at();

ALTER TABLE public.para_tasks ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users manage own tasks" ON public.para_tasks;
CREATE POLICY "Users manage own tasks"
  ON public.para_tasks FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);
