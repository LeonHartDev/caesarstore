import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { MIN_PASSWORD, validatePassword, passwordStrength, STRENGTH_LABELS } from '../lib/rules.js';
import { supabase } from '../lib/supabase.js';
import GlassPanel from '../components/GlassPanel.jsx';

export default function ResetPassword() {
  const { updatePassword } = useAuth();
  const navigate = useNavigate();
  const [ready, setReady] = useState(false);
  const [hasSession, setHasSession] = useState(false);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    // The recovery link signs the user in with a short-lived token.
    supabase.auth.getSession().then(({ data }) => {
      setHasSession(Boolean(data.session));
      setReady(true);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY' || session) setHasSession(true);
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  const onSubmit = async (event) => {
    event.preventDefault();
    setError('');
    const problem = validatePassword(password);
    if (problem) return setError(problem);
    if (password !== confirm) return setError('Passwords do not match.');
    setBusy(true);
    const { error: updateError } = await updatePassword(password);
    setBusy(false);
    if (updateError) return setError('The link expired or the password was rejected. Request a new link.');
    navigate('/account/security', { replace: true });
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
              <p className="error" style={{ margin: 0 }}>This reset link is invalid or has expired.</p>
              <Link to="/forgot-password" className="btn btn--solid">Request a new link</Link>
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
              <button type="submit" className="btn btn--solid" disabled={busy}>
                {busy ? 'Saving…' : 'Save password'}
              </button>
            </form>
          )}
        </GlassPanel>
      </div>
    </section>
  );
}
