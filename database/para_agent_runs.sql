-- ============================================================================
-- PARA by CODENIX — Table: para_agent_runs
-- Audit log of 7-stage agent planning, tool selection, execution, and confirmations.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.para_agent_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  conversation_id UUID REFERENCES public.para_conversations(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'running' CHECK (status IN ('running', 'awaiting_confirmation', 'completed', 'failed', 'cancelled')),
  plan JSONB NOT NULL DEFAULT '[]'::jsonb,
  tools_used JSONB NOT NULL DEFAULT '[]'::jsonb,
  pending_confirmation JSONB,
  error_message TEXT,
  duration_ms INTEGER,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_para_agent_runs_user ON public.para_agent_runs(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_para_agent_runs_conv ON public.para_agent_runs(conversation_id);

DROP TRIGGER IF EXISTS trg_para_agent_runs_updated_at ON public.para_agent_runs;
CREATE TRIGGER trg_para_agent_runs_updated_at
  BEFORE UPDATE ON public.para_agent_runs
  FOR EACH ROW EXECUTE FUNCTION public.para_set_updated_at();

ALTER TABLE public.para_agent_runs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users manage own agent runs" ON public.para_agent_runs;
CREATE POLICY "Users manage own agent runs"
  ON public.para_agent_runs FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);
