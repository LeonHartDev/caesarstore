import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

if (!url || !anonKey) {
  // The app still renders (with empty states) so the UI can be reviewed offline.
  console.warn('VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY are not set.');
}

const client = createClient(url || 'https://example.invalid', anonKey || 'missing-key', {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
    storageKey: 'caesar-auth',
    flowType: 'pkce',
  },
});

// Only the anon key ships to the browser. The service role key exists exclusively
// inside Supabase Edge Functions.
export const supabase = client;
export const isSupabaseConfigured = Boolean(url && anonKey);
