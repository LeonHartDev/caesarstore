import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

if (!url || !anonKey) {
  console.warn('VITE_SUPABASE_URL atau VITE_SUPABASE_ANON_KEY belum diatur.');
}

// Hanya anon key di frontend. Service role key tidak pernah ada di sini.
export const supabase = createClient(url || 'https://example.invalid', anonKey || 'missing-key', {
  auth: { persistSession: true, autoRefreshToken: true },
});
