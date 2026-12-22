import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

/** True once real credentials are present. Phase 4 connects auth and data. */
export const isSupabaseConfigured = Boolean(url && anonKey);

// Only the public anon key lives in the browser. Never put the service-role key here.
export const supabase = isSupabaseConfigured ? createClient(url, anonKey) : null;
