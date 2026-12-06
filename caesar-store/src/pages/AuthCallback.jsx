import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { supabase } from '../lib/supabase.js';
import { useAuth } from '../context/AuthContext.jsx';
import GlassPanel from '../components/GlassPanel.jsx';

// Landing route for every Supabase email link: signup confirmation, email change
// confirmation and re-authentication. PKCE codes are exchanged explicitly so the
// page works even when detectSessionInUrl cannot see the fragment.
export default function AuthCallback() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { refreshProfile } = useAuth();
  const next = params.get('next') || '/account';
  const [problem, setProblem] = useState('');

  useEffect(() => {
    let alive = true;
    const finish = async () => {
      const urlError = params.get('error_description') || params.get('error');
      if (urlError) {
        if (alive) setProblem('This link is invalid or has already been used.');
        return;
      }

      // Links from the send-email hook carry a token hash instead of a PKCE code.
      const tokenHash = params.get('token_hash');
      if (tokenHash) {
        const type = params.get('type') || 'signup';
        const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type });
        if (error && alive) {
          setProblem('This link has expired or was already used. Request a new email from your account.');
          return;
        }
      }

      const code = params.get('code');
      if (code) {
        const { error } = await supabase.auth.exchangeCodeForSession(code);
        if (error && alive) {
          setProblem('This link has expired. Request a new email from your account.');
          return;
        }
      }

      const { data } = await supabase.auth.getSession();
      if (!alive) return;
      if (!data.session) {
        setProblem('This link is invalid or has already been used. Sign in to request a new one.');
        return;
      }

      await refreshProfile?.();
      navigate(next.startsWith('/') ? next : '/account', { replace: true });
    };
    finish();
    return () => { alive = false; };
  }, [navigate, params, next, refreshProfile]);

  return (
    <section className="container section">
      <div className="auth-wrap">
        <GlassPanel className="auth-card">
          <p className="eyebrow">One moment</p>
          <h1>{problem ? 'Link problem' : 'Finishing sign-in'}</h1>
          {problem ? (
            <>
              <p className="error" style={{ margin: 0 }}>{problem}</p>
              <Link to="/sign-in" className="btn btn--solid">Go to sign in</Link>
              <Link to="/forgot-password" className="btn btn--quiet btn--sm" style={{ justifySelf: 'start' }}>
                Reset your password instead
              </Link>
            </>
          ) : (
            <>
              <p className="muted" style={{ margin: 0 }}>Verifying your secure link…</p>
              <Link to="/sign-in" className="btn btn--ghost">Back to sign in</Link>
            </>
          )}
        </GlassPanel>
      </div>
    </section>
  );
}
