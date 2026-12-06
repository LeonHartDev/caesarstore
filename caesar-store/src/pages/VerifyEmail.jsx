import { useEffect, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import GlassPanel from '../components/GlassPanel.jsx';

const COOLDOWN = 60;

export default function VerifyEmail() {
  const { user, emailVerified, resendVerification, refreshProfile } = useAuth();
  const { state } = useLocation();
  const [params] = useSearchParams();
  const email = state?.email || user?.email || params.get('email') || '';
  const [left, setLeft] = useState(COOLDOWN);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (left <= 0) return undefined;
    const timer = setTimeout(() => setLeft((value) => value - 1), 1000);
    return () => clearTimeout(timer);
  }, [left]);

  // The session is refreshed by Supabase after the email link redirects back.
  useEffect(() => {
    if (user && !emailVerified) refreshProfile?.();
  }, [user, emailVerified, refreshProfile]);

  const resend = async () => {
    if (!email || left > 0) return;
    setError('');
    setStatus('');
    const { error: sendError } = await resendVerification(email);
    if (sendError && !/rate/i.test(sendError.message)) {
      setError('We could not resend right now. Please try again shortly.');
      return;
    }
    setLeft(COOLDOWN);
    setStatus('If this address is registered, a verification email is on its way.');
  };

  return (
    <section className="container section">
      <div className="auth-wrap">
        <GlassPanel className="auth-card">
          <p className="eyebrow">Email verification</p>
          <h1 style={{ fontFamily: 'var(--font-display)', fontSize: 32, lineHeight: 1, textTransform: 'uppercase', margin: 0 }}>
            Check your inbox
          </h1>

          {emailVerified ? (
            <>
              <p className="ok-text" style={{ margin: 0 }}>Your email is verified. You can buy and top up now.</p>
              <Link to="/account" className="btn btn--solid">Go to account</Link>
            </>
          ) : (
            <>
              <p style={{ margin: 0 }}>
                We sent a verification link to <strong style={{ wordBreak: 'break-all' }}>{email || 'your email'}</strong>.
                The link expires and works once. You need a verified email to buy or top up.
              </p>
              <button type="button" className="btn btn--ghost" onClick={resend} disabled={left > 0 || !email}>
                {left > 0 ? `Resend in ${left}s` : 'Resend verification email'}
              </button>
              {status && <p className="ok-text" role="status">{status}</p>}
              {error && <p className="error" role="alert">{error}</p>}
              <p className="muted" style={{ margin: 0, fontSize: 13 }}>
                Already clicked the link? <Link to="/sign-in">Sign in</Link> — your session refreshes automatically.
              </p>
            </>
          )}
        </GlassPanel>
        <p className="muted" style={{ fontSize: 12, textAlign: 'center', margin: 0 }}>
          Limit: one email per minute, five per hour. Check the spam folder too.
        </p>
      </div>
    </section>
  );
}
