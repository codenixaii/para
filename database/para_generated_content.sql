-- ============================================================================
-- PARA by CODENIX — Table: para_generated_content
-- Stores HTML designs, posters, landing pages, SVG/Canvas animations, etc.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.para_generated_content (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  project_id UUID REFERENCES public.para_projects(id) ON DELETE SET NULL,
  conversation_id UUID REFERENCES public.para_conversations(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  content_type TEXT NOT NULL DEFAULT 'html_design' CHECK (content_type IN ('html_design', 'landing_page', 'poster', 'social_graphic', 'animation_scene', 'svg_animation', 'interactive_ui')),
  html_code TEXT NOT NULL DEFAULT '',
  css_code TEXT NOT NULL DEFAULT '',
  js_code TEXT NOT NULL DEFAULT '',
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_para_generated_user_created ON public.para_generated_content(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_para_generated_project ON public.para_generated_content(project_id);

DROP TRIGGER IF EXISTS trg_para_generated_content_updated_at ON public.para_generated_content;
CREATE TRIGGER trg_para_generated_content_updated_at
  BEFORE UPDATE ON public.para_generated_content
  FOR EACH ROW EXECUTE FUNCTION public.para_set_updated_at();

ALTER TABLE public.para_generated_content ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users manage own generated content" ON public.para_generated_content;
CREATE POLICY "Users manage own generated content"
  ON public.para_generated_content FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);
