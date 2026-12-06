-- ============================================================================
-- PARA by CODENIX — Table: para_conversations
-- Stores user chat threads optionally linked to a project.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.para_conversations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  project_id UUID REFERENCES public.para_projects(id) ON DELETE SET NULL,
  title TEXT NOT NULL DEFAULT 'New Conversation',
  mode TEXT NOT NULL DEFAULT 'agent' CHECK (mode IN ('agent', 'creative', 'animation')),
  is_pinned BOOLEAN NOT NULL DEFAULT false,
  last_message_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_para_conversations_user_last ON public.para_conversations(user_id, last_message_at DESC);
CREATE INDEX IF NOT EXISTS idx_para_conversations_project ON public.para_conversations(project_id);

DROP TRIGGER IF EXISTS trg_para_conversations_updated_at ON public.para_conversations;
CREATE TRIGGER trg_para_conversations_updated_at
  BEFORE UPDATE ON public.para_conversations
  FOR EACH ROW EXECUTE FUNCTION public.para_set_updated_at();

ALTER TABLE public.para_conversations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users manage own conversations" ON public.para_conversations;
CREATE POLICY "Users manage own conversations"
  ON public.para_conversations FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);
