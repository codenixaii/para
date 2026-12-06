-- ============================================================================
-- PARA by CODENIX — Table: para_integrations
-- Stores per-user Composio connected account references (NO raw OAuth tokens).
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.para_integrations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  app_slug TEXT NOT NULL,
  app_name TEXT NOT NULL,
  composio_entity_id TEXT NOT NULL,
  composio_connection_id TEXT,
  status TEXT NOT NULL DEFAULT 'disconnected' CHECK (status IN ('connected', 'pending', 'disconnected', 'expired', 'revoked', 'error')),
  scopes JSONB NOT NULL DEFAULT '[]'::jsonb,
  connected_at TIMESTAMPTZ,
  last_verified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT uq_para_integrations_user_app UNIQUE (user_id, app_slug)
);

CREATE INDEX IF NOT EXISTS idx_para_integrations_user ON public.para_integrations(user_id, status);
CREATE INDEX IF NOT EXISTS idx_para_integrations_conn_id ON public.para_integrations(composio_connection_id);

DROP TRIGGER IF EXISTS trg_para_integrations_updated_at ON public.para_integrations;
CREATE TRIGGER trg_para_integrations_updated_at
  BEFORE UPDATE ON public.para_integrations
  FOR EACH ROW EXECUTE FUNCTION public.para_set_updated_at();

ALTER TABLE public.para_integrations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users manage own integrations" ON public.para_integrations;
CREATE POLICY "Users manage own integrations"
  ON public.para_integrations FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);
