import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { MIN_PASSWORD, validatePassword, passwordStrength, STRENGTH_LABELS } from '../lib/rules.js';
import { supabase } from '../lib/supabase.js';
import GlassPanel from '../components/GlassPanel.jsx';

export default function ResetPassword() {
  const { updatePassword, refreshProfile } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [ready, setReady] = useState(false);
  const [hasSession, setHasSession] = useState(false);
  const [linkError, setLinkError] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    const urlError = params.get('error_description') || params.get('error');
    if (urlError) {
      setLinkError('This reset link is invalid or has already been used.');
      setReady(true);
      return undefined;
    }

    const code = params.get('code');
    const finish = async () => {
      if (code) {
        const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(code);
        if (exchangeError && alive) {
          setLinkError('This reset link has expired or was already used.');
          setReady(true);
          return;
        }
      }
      const { data } = await supabase.auth.getSession();
      if (!alive) return;
      // A recovery link always produces a session; without one the link is stale.
      setHasSession(Boolean(data.session));
      if (!data.session) setLinkError('This reset link is invalid, expired, or was already used.');
      setReady(true);
    };
    finish();

    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY' || session) {
        setHasSession(true);
        setLinkError('');
        setReady(true);
      }
    });
    return () => {
      alive = false;
      sub.subscription.unsubscribe();
    };
  }, [params]);

  const onSubmit = async (event) => {
    event.preventDefault();
    setError('');
    const problem = validatePassword(password);
    if (problem) return setError(problem);
    if (password !== confirm) return setError('Passwords do not match.');

    setBusy(true);
    const { error: updateError } = await updatePassword(password);
    if (updateError) {
      setBusy(false);
      setError('The password could not be saved. The link may have expired — request a new one.');
      return undefined;
    }
    try {
      await supabase.rpc('account_note', { p_action: 'account.password_reset_completed' });
    } catch { /* audit is best effort */ }
    await refreshProfile?.();
    setBusy(false);
    navigate('/sign-in?notice=password_reset', { replace: true });
    return undefined;
  };

  const strength = passwordStrength(password);

  return (
    <section className="container section">
      <div className="auth-wrap">
        <GlassPanel className="auth-card">
          <p className="eyebrow">New password</p>
          <h1>Choose a new password</h1>
          {!ready ? (
            <p className="muted" style={{ margin: 0 }}>Checking your reset link…</p>
          ) : !hasSession ? (
            <>
              <p className="error" style={{ margin: 0 }}>{linkError || 'This reset link is invalid or has expired.'}</p>
              <p className="muted" style={{ margin: 0, fontSize: 13 }}>
                Reset links work once and expire after an hour. Requesting a new one invalidates the old link.
              </p>
              <Link to="/forgot-password" className="btn btn--solid">Request a new link</Link>
              <Link to="/sign-in" className="btn btn--quiet btn--sm" style={{ justifySelf: 'start' }}>Back to sign in</Link>
            </>
          ) : (
            <form className="form" onSubmit={onSubmit} noValidate>
              <label className="field-label">
                New password (min {MIN_PASSWORD})
                <input className="field" type="password" autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} />
              </label>
              <div className="strength" aria-hidden="true">
                {[0, 1, 2, 3].map((index) => (
                  <span key={index} className={index < strength ? `on${strength <= 1 ? ' weak' : ''}` : ''} />
                ))}
              </div>
              <span className="field-hint" aria-live="polite">Strength: {STRENGTH_LABELS[strength]}</span>
              <label className="field-label">
                Repeat password
                <input className="field" type="password" autoComplete="new-password" value={confirm} onChange={(event) => setConfirm(event.target.value)} />
              </label>
              {error && <p className="error" role="alert">{error}</p>}
              <button type="submit" className="btn btn--solid" disabled={busy} aria-busy={busy}>
                {busy ? 'Saving…' : 'Save password'}
              </button>
              <Link to="/forgot-password" className="btn btn--quiet btn--sm" style={{ justifySelf: 'start' }}>Link expired? Request a new one</Link>
            </form>
          )}
        </GlassPanel>
      </div>
    </section>
  );
}
