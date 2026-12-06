-- ============================================================================
-- PARA by CODENIX — Table: para_messages
-- Stores individual messages, attachments metadata, and agent traces.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.para_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID NOT NULL REFERENCES public.para_conversations(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('user', 'assistant', 'system', 'tool')),
  content TEXT NOT NULL DEFAULT '',
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_para_messages_conv_created ON public.para_messages(conversation_id, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_para_messages_user ON public.para_messages(user_id);

DROP TRIGGER IF EXISTS trg_para_messages_updated_at ON public.para_messages;
CREATE TRIGGER trg_para_messages_updated_at
  BEFORE UPDATE ON public.para_messages
  FOR EACH ROW EXECUTE FUNCTION public.para_set_updated_at();

ALTER TABLE public.para_messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users manage own messages" ON public.para_messages;
CREATE POLICY "Users manage own messages"
  ON public.para_messages FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);
