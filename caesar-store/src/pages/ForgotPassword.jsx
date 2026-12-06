import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { normalizeEmail, validateEmail, GENERIC_RESET_MESSAGE } from '../lib/rules.js';
import Turnstile from '../components/Turnstile.jsx';
import GlassPanel from '../components/GlassPanel.jsx';
import { CAPTCHA_ENABLED, verifyCaptchaToken } from '../lib/captcha.js';

const COOLDOWN_SECONDS = 60;

export default function ForgotPassword() {
  const { requestPasswordReset } = useAuth();
  const [email, setEmail] = useState('');
  const [token, setToken] = useState(null);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [left, setLeft] = useState(0);

  useEffect(() => {
    if (left <= 0) return undefined;
    const timer = setTimeout(() => setLeft((value) => value - 1), 1000);
    return () => clearTimeout(timer);
  }, [left]);

  const onSubmit = async (event) => {
    event.preventDefault();
    setError('');
    if (left > 0) return undefined;
    const emailError = validateEmail(email);
    if (emailError) return setError(emailError);
    if (CAPTCHA_ENABLED && !token) return setError('Complete the human verification.');

    setBusy(true);
    if (CAPTCHA_ENABLED) {
      try {
        await verifyCaptchaToken(token, 'reset');
      } catch (err) {
        setBusy(false);
        setError(err instanceof Error ? err.message : 'Verification failed.');
        return undefined;
      }
    }
    const { error: resetError } = await requestPasswordReset(normalizeEmail(email));
    setBusy(false);
    if (resetError && /rate/i.test(resetError.message)) {
      setLeft(COOLDOWN_SECONDS);
      return setError('Too many requests. Please wait a minute before trying again.');
    }
    // Always the same answer, whether or not the address exists.
    setLeft(COOLDOWN_SECONDS);
    setSent(true);
    return undefined;
  };

  return (
    <section className="container section">
      <div className="auth-wrap">
        <GlassPanel className="auth-card">
          <p className="eyebrow">Password reset</p>
          <h1>Reset access</h1>
          {sent ? (
            <>
              <p className="ok-text" style={{ margin: 0 }}>{GENERIC_RESET_MESSAGE}</p>
              <p className="muted" style={{ margin: 0, fontSize: 13 }}>
                The link expires in one hour and works once. Check the spam folder if it does not arrive.
              </p>
              <div className="row">
                <button
                  type="button"
                  className="btn btn--ghost btn--sm"
                  disabled={busy || left > 0}
                  onClick={() => setSent(false)}
                >
                  {left > 0 ? `Resend available in ${left}s` : 'Use another email'}
                </button>
                <Link to="/sign-in" className="btn btn--solid btn--sm">Back to sign in</Link>
              </div>
            </>
          ) : (
            <form className="form" onSubmit={onSubmit} noValidate>
              <label className="field-label">
                Account email
                <input
                  className="field"
                  type="email"
                  autoComplete="email"
                  autoCapitalize="none"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  maxLength={254}
                />
              </label>
              {CAPTCHA_ENABLED && <Turnstile action="reset" onToken={setToken} />}
              {error && <p className="error" role="alert">{error}</p>}
              <button type="submit" className="btn btn--solid" disabled={busy || left > 0} aria-busy={busy}>
                {busy ? 'Sending…' : left > 0 ? `Try again in ${left}s` : 'Send reset link'}
              </button>
              <Link to="/sign-in" className="btn btn--quiet btn--sm" style={{ justifySelf: 'start' }}>Back to sign in</Link>
            </form>
          )}
        </GlassPanel>
      </div>
    </section>
  );
}
