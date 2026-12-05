import { useEffect } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { supabase } from '../lib/supabase.js';
import { useAuth } from '../context/AuthContext.jsx';
import GlassPanel from '../components/GlassPanel.jsx';

// Landing route for Supabase email links. PKCE codes are exchanged by the SDK when
// detectSessionInUrl is on; we just refresh the profile and continue.
export default function AuthCallback() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { refreshProfile } = useAuth();
  const next = params.get('next') || '/account';

  useEffect(() => {
    let alive = true;
    const finish = async () => {
      const code = params.get('code');
      if (code) await supabase.auth.exchangeCodeForSession(code);
      else if (params.get('error')) {
        if (alive) navigate('/sign-in?error=link_expired', { replace: true });
        return;
      }
      await supabase.auth.getSession();
      await refreshProfile?.();
      if (alive) navigate(next.startsWith('/') ? next : '/account', { replace: true });
    };
    finish();
    return () => { alive = false; };
  }, [navigate, params, next, refreshProfile]);

  return (
    <section className="container section">
      <div className="auth-wrap">
        <GlassPanel className="auth-card">
          <p className="eyebrow">One moment</p>
          <h1>Finishing sign-in</h1>
          <p className="muted" style={{ margin: 0 }}>Verifying your secure link…</p>
          <Link to="/sign-in" className="btn btn--ghost">Back to sign in</Link>
        </GlassPanel>
      </div>
    </section>
  );
}
