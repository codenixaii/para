-- ============================================================================
-- PARA by CODENIX — Table: para_usage & Atomic UTC Daily Quota RPCs
-- Enforces 40 messages per UTC day per user atomically to prevent race conditions.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.para_usage (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  usage_date DATE NOT NULL DEFAULT (timezone('utc', now()))::date,
  message_count INTEGER NOT NULL DEFAULT 0 CHECK (message_count >= 0),
  daily_limit INTEGER NOT NULL DEFAULT 40 CHECK (daily_limit > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT uq_para_usage_user_date UNIQUE (user_id, usage_date)
);

CREATE INDEX IF NOT EXISTS idx_para_usage_user_date ON public.para_usage(user_id, usage_date DESC);

DROP TRIGGER IF EXISTS trg_para_usage_updated_at ON public.para_usage;
CREATE TRIGGER trg_para_usage_updated_at
  BEFORE UPDATE ON public.para_usage
  FOR EACH ROW EXECUTE FUNCTION public.para_set_updated_at();

ALTER TABLE public.para_usage ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view own usage" ON public.para_usage;
CREATE POLICY "Users can view own usage"
  ON public.para_usage FOR SELECT
  USING (auth.uid() = user_id);

-- Note: Direct client INSERT/UPDATE on para_usage is intentionally NOT granted;
-- quota mutations happen exclusively via the atomic SECURITY DEFINER RPC below
-- which verifies auth.uid() so clients cannot spoof or reset their own counters.

CREATE OR REPLACE FUNCTION public.para_get_daily_quota(p_limit INTEGER DEFAULT 40)
RETURNS TABLE (
  allowed BOOLEAN,
  used INTEGER,
  remaining INTEGER,
  daily_limit INTEGER,
  usage_date DATE,
  resets_at TIMESTAMPTZ
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_today DATE := (timezone('utc', now()))::date;
  v_used INTEGER := 0;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  SELECT u.message_count INTO v_used
  FROM public.para_usage u
  WHERE u.user_id = v_user_id AND u.usage_date = v_today;

  v_used := COALESCE(v_used, 0);

  RETURN QUERY SELECT
    (v_used < p_limit) AS allowed,
    v_used AS used,
    GREATEST(0, p_limit - v_used) AS remaining,
    p_limit AS daily_limit,
    v_today AS usage_date,
    ((v_today + 1)::timestamp AT TIME ZONE 'UTC') AS resets_at;
END;
$$;

CREATE OR REPLACE FUNCTION public.para_consume_daily_quota(p_limit INTEGER DEFAULT 40)
RETURNS TABLE (
  allowed BOOLEAN,
  used INTEGER,
  remaining INTEGER,
  daily_limit INTEGER,
  usage_date DATE,
  resets_at TIMESTAMPTZ
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_today DATE := (timezone('utc', now()))::date;
  v_used INTEGER;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  -- Ensure today's row exists safely under concurrency
  INSERT INTO public.para_usage (user_id, usage_date, message_count, daily_limit)
  VALUES (v_user_id, v_today, 0, p_limit)
  ON CONFLICT (user_id, usage_date) DO NOTHING;

  -- Atomic conditional increment: only succeeds if message_count < p_limit
  UPDATE public.para_usage
  SET message_count = message_count + 1,
      daily_limit = p_limit
  WHERE user_id = v_user_id
    AND usage_date = v_today
    AND message_count < p_limit
  RETURNING message_count INTO v_used;

  IF v_used IS NOT NULL THEN
    RETURN QUERY SELECT
      TRUE AS allowed,
      v_used AS used,
      GREATEST(0, p_limit - v_used) AS remaining,
      p_limit AS daily_limit,
      v_today AS usage_date,
      ((v_today + 1)::timestamp AT TIME ZONE 'UTC') AS resets_at;
  ELSE
    SELECT u.message_count INTO v_used
    FROM public.para_usage u
    WHERE u.user_id = v_user_id AND u.usage_date = v_today;

    v_used := COALESCE(v_used, p_limit);

    RETURN QUERY SELECT
      FALSE AS allowed,
      v_used AS used,
      0 AS remaining,
      p_limit AS daily_limit,
      v_today AS usage_date,
      ((v_today + 1)::timestamp AT TIME ZONE 'UTC') AS resets_at;
  END IF;
END;
$$;

GRANT EXECUTE ON FUNCTION public.para_get_daily_quota(INTEGER) TO authenticated;
GRANT EXECUTE ON FUNCTION public.para_consume_daily_quota(INTEGER) TO authenticated;
