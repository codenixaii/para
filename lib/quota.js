export const DAILY_MESSAGE_LIMIT = 40;

/**
 * Reads the authenticated user's current UTC daily quota without consuming a message.
 */
export async function getDailyQuota(supabase) {
  const { data, error } = await supabase.rpc('para_get_daily_quota', {
    p_limit: DAILY_MESSAGE_LIMIT
  });

  if (error) {
    throw new Error(`Failed to check daily quota: ${error.message}`);
  }

  const row = Array.isArray(data) ? data[0] : data;
  return normalizeQuotaRow(row);
}

/**
 * Atomically consumes 1 message from the user's 40/day UTC quota in PostgreSQL.
 * Concurrent requests cannot bypass the limit.
 */
export async function consumeDailyQuota(supabase) {
  const { data, error } = await supabase.rpc('para_consume_daily_quota', {
    p_limit: DAILY_MESSAGE_LIMIT
  });

  if (error) {
    throw new Error(`Failed to enforce daily quota: ${error.message}`);
  }

  const row = Array.isArray(data) ? data[0] : data;
  return normalizeQuotaRow(row);
}

function normalizeQuotaRow(row) {
  if (!row) {
    const now = new Date();
    const tomorrowUtc = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1));
    return {
      allowed: true,
      used: 0,
      remaining: DAILY_MESSAGE_LIMIT,
      daily_limit: DAILY_MESSAGE_LIMIT,
      usage_date: now.toISOString().slice(0, 10),
      resets_at: tomorrowUtc.toISOString()
    };
  }
  return {
    allowed: Boolean(row.allowed),
    used: Number(row.used ?? 0),
    remaining: Number(row.remaining ?? DAILY_MESSAGE_LIMIT),
    daily_limit: Number(row.daily_limit ?? DAILY_MESSAGE_LIMIT),
    usage_date: row.usage_date,
    resets_at: row.resets_at
  };
}
