import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { supabase, isSupabaseConfigured } from '../lib/supabase.js';
import { EMAIL_LINKS } from '../config/urls.js';

const AuthContext = createContext(null);

// Cosmetic only: the server re-checks public.user_roles for every privileged call.
function roleFromToken(token) {
  try {
    const payload = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const json = JSON.parse(atob(payload));
    return json.user_role || 'customer';
  } catch {
    return 'customer';
  }
}

// Storage-level theme/locale survive sign-out and work before the profile loads.
const THEME_KEY = 'caesar:theme';
const LOCALE_KEY = 'caesar:locale';

function readLocal(key, fallback) {
  try {
    return localStorage.getItem(key) || fallback;
  } catch {
    return fallback;
  }
}

const PROFILE_COLUMNS = 'id, display_name, username, avatar_url, marketing_opt_in, whatsapp, theme, locale';

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const [ready, setReady] = useState(!isSupabaseConfigured);
  const [profile, setProfile] = useState(null);
  const [profileError, setProfileError] = useState('');
  const [profileVersion, setProfileVersion] = useState(0);

  useEffect(() => {
    if (!isSupabaseConfigured) return undefined;
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session ?? null);
      setReady(true);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next ?? null);
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  const user = session?.user ?? null;

  // Mirror the stored theme onto the document as soon as the profile arrives.
  useEffect(() => {
    if (!profile?.theme) return;
    document.documentElement.setAttribute('data-theme', profile.theme);
    document.cookie = `theme=${profile.theme}; path=/; max-age=31536000; SameSite=Lax`;
  }, [profile?.theme]);

  const loadProfile = useCallback(async () => {
    if (!user) {
      setProfile(null);
      setProfileError('');
      return;
    }
    const { data, error } = await supabase
      .from('profiles')
      .select(PROFILE_COLUMNS)
      .eq('id', user.id)
      .maybeSingle();

    if (error) {
      setProfileError(error.message);
      // The row can be missing for accounts created before the signup trigger.
      // Recreate it once; the RLS policy allows id = auth.uid() only.
      const { error: insertError } = await supabase
        .from('profiles')
        .upsert(
          {
            id: user.id,
            display_name: user.email?.split('@')[0] ?? null,
            locale: readLocal(LOCALE_KEY, 'en'),
          },
          { onConflict: 'id', ignoreDuplicates: true },
        );
      if (insertError) return;
      const { data: retry } = await supabase
        .from('profiles')
        .select(PROFILE_COLUMNS)
        .eq('id', user.id)
        .maybeSingle();
      setProfile(retry ?? null);
      return;
    }

    setProfileError('');
    // A missing row is not an error for a freshly confirmed account: create it.
    if (!data) {
      const { error: insertError } = await supabase
        .from('profiles')
        .upsert(
          {
            id: user.id,
            display_name: user.email?.split('@')[0] ?? null,
            locale: readLocal(LOCALE_KEY, 'en'),
          },
          { onConflict: 'id', ignoreDuplicates: true },
        );
      if (insertError) {
        setProfileError(insertError.message);
        return;
      }
      const { data: retry } = await supabase
        .from('profiles')
        .select(PROFILE_COLUMNS)
        .eq('id', user.id)
        .maybeSingle();
      setProfile(retry ?? null);
      return;
    }
    setProfile(data);
  }, [user]);

  useEffect(() => { loadProfile(); }, [loadProfile]);

  const refreshProfile = useCallback(async () => {
    await loadProfile();
    setProfileVersion((v) => v + 1);
  }, [loadProfile]);

  const updateProfile = useCallback(async (patch) => {
    if (!user) return { error: new Error('authentication_required') };
    const allowed = ['display_name', 'username', 'whatsapp', 'avatar_url', 'marketing_opt_in', 'theme', 'locale'];
    const clean = Object.fromEntries(
      Object.entries(patch).filter(([key, value]) => allowed.includes(key) && value !== undefined),
    );
    if (!Object.keys(clean).length) return { error: null };

    const { data, error } = await supabase
      .from('profiles')
      .update(clean)
      .eq('id', user.id)
      .select(PROFILE_COLUMNS)
      .maybeSingle();
    if (error) return { error };
    if (data) setProfile(data);
    setProfileVersion((v) => v + 1);
    return { data, error: null };
  }, [user]);

  const emailVerified = Boolean(user?.email_confirmed_at || user?.confirmed_at);

  const value = useMemo(() => {
    const role = session?.access_token ? roleFromToken(session.access_token) : 'customer';
    return {
      session,
      user,
      role,
      isAdmin: role === 'admin',
      ready,
      profile,
      profileError,
      profileVersion,
      emailVerified,
      displayName: profile?.display_name || profile?.username || user?.email?.split('@')[0] || 'Account',
      username: profile?.username || '',
      avatarUrl: profile?.avatar_url || null,
      locale: profile?.locale || readLocal(LOCALE_KEY, 'en'),
      theme: profile?.theme || null,
      refreshProfile,
      updateProfile,

      signUp: (email, password, username) =>
        supabase.auth.signUp({
          email,
          password,
          options: {
            emailRedirectTo: EMAIL_LINKS.confirm,
            data: { username, locale: readLocal(LOCALE_KEY, 'en') },
          },
        }),
      signIn: (email, password) => supabase.auth.signInWithPassword({ email, password }),
      resendVerification: (email) =>
        supabase.auth.resend({
          type: 'signup',
          email,
          options: { emailRedirectTo: EMAIL_LINKS.confirm },
        }),
      requestPasswordReset: (email) =>
        supabase.auth.resetPasswordForEmail(email, { redirectTo: EMAIL_LINKS.recovery }),
      updatePassword: (password) => supabase.auth.updateUser({ password }),
      updateEmail: (email) =>
        supabase.auth.updateUser({ email }, { emailRedirectTo: EMAIL_LINKS.emailChange }),
      signOut: () => supabase.auth.signOut(),
      signOutEverywhere: async () => {
        const { error } = await supabase.auth.signOut({ scope: 'global' });
        if (error) return { error };
        return { error: null };
      },
    };
  }, [session, user, ready, profile, profileError, profileVersion, emailVerified, refreshProfile, updateProfile]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}
