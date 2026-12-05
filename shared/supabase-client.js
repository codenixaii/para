// Shared Supabase Client & Auth Guard for Para AI
window.PARA_CONFIG = {
  SUPABASE_URL: 'https://rnlwrngfgvznndlekmrz.supabase.co',
  SUPABASE_KEY: 'sb_publishable_mtI0_ZBvU_n5oRuqV58QHg_qJt3Gfyt',
  DAILY_LIMIT: 40
};

window.paraSupabase = window.supabase.createClient(
  window.PARA_CONFIG.SUPABASE_URL,
  window.PARA_CONFIG.SUPABASE_KEY
);

// Strict Auth Guard: Guests are NOT allowed — redirect immediately to auth.html
window.requireParaAuth = async function () {
  const { data: { session }, error } = await window.paraSupabase.auth.getSession();
  if (error || !session || !session.user) {
    const next = encodeURIComponent(window.location.pathname + window.location.search);
    window.location.replace(`/auth.html?next=${next}`);
    return null;
  }
  return session;
};

// Compute UTC date string (YYYY-MM-DD) and countdown to 00:00 Greenwich (UTC)
window.getGreenwichQuotaInfo = function (profile) {
  const now = new Date();
  const todayUtc = now.toISOString().slice(0, 10);
  const nextMidnightUtc = new Date(Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate() + 1,
    0, 0, 0
  ));
  const diffMs = Math.max(0, nextMidnightUtc - now);
  const hrs = Math.floor(diffMs / 3600000);
  const mins = Math.floor((diffMs % 3600000) / 60000);

  let used = 0;
  if (profile && profile.last_reset_utc_date === todayUtc) {
    used = Number(profile.daily_message_count || 0);
  }
  const limit = window.PARA_CONFIG.DAILY_LIMIT;
  return {
    used,
    limit,
    remaining: Math.max(0, limit - used),
    todayUtc,
    resetCountdown: `${String(hrs).padStart(2, '0')}h ${String(mins).padStart(2, '0')}m`
  };
};

window.fetchParaProfile = async function (userId) {
  const { data } = await window.paraSupabase
    .from('para_profiles')
    .select('*')
    .eq('id', userId)
    .maybeSingle();
  return data;
};

window.paraSignOut = async function () {
  await window.paraSupabase.auth.signOut();
  window.location.replace('/auth.html');
};
