import { createClient, SupabaseClient } from '@supabase/supabase-js';

const DEFAULT_SUPABASE_URL = 'https://gixjwhvwkvtesvctwsyw.supabase.co/rest/v1/';
const DEFAULT_SUPABASE_ANON_KEY = 'sb_publishable_ggZW15gtT5o06OjSAayw6g_BKMa92U7';

function normalizeSupabaseProjectUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return 'https://gixjwhvwkvtesvctwsyw.supabase.co';
  // @supabase/supabase-js requires the project base URL (not the /rest/v1/ path)
  return trimmed.replace(/\/rest\/v1\/?$/i, '').replace(/\/+$/, '');
}

const envUrl =
  typeof import.meta !== 'undefined' && import.meta.env?.VITE_SUPABASE_URL
    ? String(import.meta.env.VITE_SUPABASE_URL)
    : '';

const envAnonKey =
  typeof import.meta !== 'undefined' && import.meta.env?.VITE_SUPABASE_ANON_KEY
    ? String(import.meta.env.VITE_SUPABASE_ANON_KEY)
    : '';

export const SUPABASE_URL = normalizeSupabaseProjectUrl(envUrl || DEFAULT_SUPABASE_URL);
export const SUPABASE_ANON_KEY = (envAnonKey || DEFAULT_SUPABASE_ANON_KEY).trim();

export const supabase: SupabaseClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
  },
});

export interface SupabaseHealthStatus {
  connected: boolean;
  latencyMs?: number;
  error?: string;
  checkedAt: string;
}

export async function checkSupabaseConnection(): Promise<SupabaseHealthStatus> {
  const started = typeof performance !== 'undefined' ? performance.now() : Date.now();
  try {
    const { error } = await supabase
      .from('qr_codes')
      .select('id', { count: 'exact', head: true });
    const ended = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (error) {
      return {
        connected: false,
        latencyMs: Math.round(ended - started),
        error: error.message || 'Database connection check failed.',
        checkedAt: new Date().toISOString(),
      };
    }
    return {
      connected: true,
      latencyMs: Math.round(ended - started),
      checkedAt: new Date().toISOString(),
    };
  } catch (err) {
    return {
      connected: false,
      error: err instanceof Error ? err.message : 'Unable to reach Supabase endpoint.',
      checkedAt: new Date().toISOString(),
    };
  }
}
