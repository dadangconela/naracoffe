import { createClient } from '@supabase/supabase-js';

export const isLocalDbEnabled =
  import.meta.env.DEV &&
  String(import.meta.env.VITE_USE_LOCAL_DB || '').toLowerCase() === 'true';

const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL || '').trim();
const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY || '').trim();

export const isSupabaseConfigured = Boolean(
  !isLocalDbEnabled &&
    supabaseUrl &&
    supabaseAnonKey &&
    !supabaseUrl.includes('YOUR-PROJECT-ID') &&
    !supabaseAnonKey.includes('YOUR-SUPABASE-ANON')
);

export const isDatabaseConnected = isLocalDbEnabled || isSupabaseConfigured;

export const supabase = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey)
  : null;
