import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { supabase, isSupabaseConfigured } from '../lib/supabase.js';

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

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const [ready, setReady] = useState(!isSupabaseConfigured);
  const [profile, setProfile] = useState(null);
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

  const loadProfile = useCallback(async () => {
    if (!user) {
      setProfile(null);
      return;
    }
    const { data } = await supabase
      .from('profiles')
      .select('id, display_name, username, avatar_url, marketing_opt_in, whatsapp')
      .eq('id', user.id)
      .maybeSingle();
    if (data) setProfile(data);
  }, [user]);

  useEffect(() => { loadProfile(); }, [loadProfile]);

  const refreshProfile = useCallback(async () => {
    await loadProfile();
    setProfileVersion((v) => v + 1);
  }, [loadProfile]);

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
      profileVersion,
      emailVerified,
      displayName: profile?.display_name || profile?.username || user?.email?.split('@')[0] || 'Account',
      avatarUrl: profile?.avatar_url || null,
      refreshProfile,

      signUp: (email, password, username) =>
        supabase.auth.signUp({
          email,
          password,
          options: {
            emailRedirectTo: `${window.location.origin}/auth/callback?next=/account`,
            data: { username },
          },
        }),
      signIn: (email, password) => supabase.auth.signInWithPassword({ email, password }),
      resendVerification: (email) =>
        supabase.auth.resend({
          type: 'signup',
          email,
          options: { emailRedirectTo: `${window.location.origin}/auth/callback?next=/account` },
        }),
      requestPasswordReset: (email) =>
        supabase.auth.resetPasswordForEmail(email, {
          redirectTo: `${window.location.origin}/reset-password`,
        }),
      updatePassword: (password) => supabase.auth.updateUser({ password }),
      signOut: () => supabase.auth.signOut(),
      signOutEverywhere: async () => {
        const { data: { session: current } } = await supabase.auth.getSession();
        if (!current?.access_token) return { error: new Error('no session') };
        const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/account-actions`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', Authorization: `Bearer ${current.access_token}` },
          body: JSON.stringify({ action: 'revoke_all' }),
        });
        await supabase.auth.signOut();
        return { error: res.ok ? null : new Error('could not revoke sessions') };
      },
    };
  }, [session, user, ready, profile, profileVersion, emailVerified, refreshProfile]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}
