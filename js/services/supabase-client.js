import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

export const SUPABASE_URL = 'https://rnlwrngfgvznndlekmrz.supabase.co';
export const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_mtI0_ZBvU-n5oRuqV58QHg_qJt3Gfyt';

export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true
  }
});

export async function getSession() {
  const { data, error } = await supabase.auth.getSession();
  if (error) return null;
  return data?.session || null;
}

export async function getAccessToken() {
  const session = await getSession();
  return session?.access_token || null;
}

/**
 * Enforces strict authentication on every protected PARA page.
 * Unauthenticated visitors are immediately redirected to /auth.html.
 */
export async function requireAuth() {
  const session = await getSession();
  if (!session || !session.user) {
    const next = encodeURIComponent(window.location.pathname + window.location.search);
    window.location.replace(`/auth.html?next=${next}`);
    return null;
  }
  return session;
}

export async function signOut() {
  await supabase.auth.signOut();
  window.location.replace('/auth.html');
}
