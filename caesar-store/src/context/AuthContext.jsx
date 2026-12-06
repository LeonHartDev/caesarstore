import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { supabase, isSupabaseConfigured } from '../lib/supabase.js';
import { EMAIL_LINKS } from '../config/urls.js';
import {
  useTheme,
  isTheme,
  readPendingTheme,
  clearPendingTheme,
  writeTheme,
} from './ThemeContext.jsx';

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

// Storage-level locale survives sign-out and works before the profile loads.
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
  const themeCtx = useTheme();
  const setTheme = themeCtx?.set;
  const [session, setSession] = useState(null);
  const [ready, setReady] = useState(!isSupabaseConfigured);
  const [profile, setProfile] = useState(null);
  const [profileError, setProfileError] = useState('');
  const [profileVersion, setProfileVersion] = useState(0);
  const themeReqId = useRef(0);
  const inFlightTheme = useRef(null);
  const syncedPendingKey = useRef('');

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

  useEffect(() => {
    if (!user) syncedPendingKey.current = '';
  }, [user]);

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

    const hasTheme = Object.prototype.hasOwnProperty.call(clean, 'theme');
    const myThemeReq = hasTheme ? ++themeReqId.current : 0;
    if (hasTheme) inFlightTheme.current = clean.theme;

    let data;
    let error;
    try {
      ({ data, error } = await supabase
        .from('profiles')
        .update(clean)
        .eq('id', user.id)
        .select(PROFILE_COLUMNS)
        .maybeSingle());
    } finally {
      if (hasTheme && myThemeReq === themeReqId.current) {
        inFlightTheme.current = null;
      }
    }
    if (error) return { error };
    if (hasTheme && myThemeReq === themeReqId.current && data?.theme === clean.theme) {
      clearPendingTheme(clean.theme);
    }
    if (data) {
      setProfile((prev) => {
        if (hasTheme && myThemeReq !== themeReqId.current && prev) {
          return { ...data, theme: prev.theme };
        }
        return data;
      });
    }
    setProfileVersion((v) => v + 1);
    return { data, error: null };
  }, [user]);

  // Keep ThemeContext, DOM, storage, and profile aligned without clobbering a
  // newer local toggle that has not yet been saved to Supabase.
  useEffect(() => {
    if (!profile) return;
    const pending = readPendingTheme();
    if (pending) {
      if (profile.theme === pending) {
        clearPendingTheme(pending);
        return;
      }
      if (inFlightTheme.current === pending) return;
      const attemptKey = `${profile.id}:${pending}`;
      if (syncedPendingKey.current !== attemptKey) {
        syncedPendingKey.current = attemptKey;
        updateProfile({ theme: pending });
      }
      return;
    }
    if (!isTheme(profile.theme)) return;
    if (setTheme) setTheme(profile.theme);
    else writeTheme(profile.theme);
  }, [profile, setTheme, updateProfile]);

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
