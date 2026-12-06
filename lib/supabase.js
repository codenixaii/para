import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = process.env.SUPABASE_URL || 'https://rnlwrngfgvznndlekmrz.supabase.co';
const SUPABASE_PUBLISHABLE_KEY =
  process.env.SUPABASE_PUBLISHABLE_KEY || 'sb_publishable_mtI0_ZBvU-n5oRuqV58QHg_qJt3Gfyt';

/**
 * Extracts and verifies the Supabase JWT from Authorization: Bearer <token>.
 * Returns { user, token, supabase } where `supabase` is scoped to the user's JWT
 * so PostgreSQL RLS policies (auth.uid() = user_id) are strictly enforced.
 */
export async function requireAuthenticatedUser(req) {
  const authHeader = req.headers?.authorization || req.headers?.Authorization || '';
  const match = /^Bearer\s+(.+)$/i.exec(authHeader);
  if (!match) {
    const err = new Error('Authentication required. Please sign in to use PARA.');
    err.status = 401;
    err.code = 'UNAUTHORIZED';
    throw err;
  }

  const token = match[1].trim();
  if (!token) {
    const err = new Error('Invalid authorization token.');
    err.status = 401;
    err.code = 'UNAUTHORIZED';
    throw err;
  }

  const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false
    },
    global: {
      headers: {
        Authorization: `Bearer ${token}`
      }
    }
  });

  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data?.user) {
    const err = new Error('Your session has expired or is invalid. Please sign in again.');
    err.status = 401;
    err.code = 'INVALID_SESSION';
    throw err;
  }

  return {
    user: data.user,
    token,
    supabase
  };
}
