import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { normalizeEmail, validateEmail, GENERIC_AUTH_ERROR } from '../lib/rules.js';
import Turnstile from '../components/Turnstile.jsx';
import GlassPanel from '../components/GlassPanel.jsx';
import { CAPTCHA_ENABLED, verifyCaptchaToken } from '../lib/captcha.js';

const MAX_LOCAL_FAILURES = 3;

export default function SignIn() {
  const { user, signIn, resendVerification, ready } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const next = params.get('next') || '/account';
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [needsCaptcha, setNeedsCaptcha] = useState(false);
  const [captchaToken, setCaptchaToken] = useState(null);
  const [unverified, setUnverified] = useState(false);
  const [resent, setResent] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    // Only redirect people who arrived already signed in. After a successful
    // submit the handler below navigates, so this must not race it.
    if (ready && user && !busy) navigate(next.startsWith('/') ? next : '/account', { replace: true });
  }, [ready, user, navigate, next, busy]);

  // Supabase appends ?error=link_expired / ?notice=... to redirect links.
  useEffect(() => {
    const noticeKey = params.get('notice');
    if (noticeKey === 'signed_out_everywhere') setError('You were signed out on every device.');
    if (noticeKey === 'password_reset') setResent('Password saved. Sign in with your new password.');
    if (params.get('error') === 'link_expired') setError('That link expired. Sign in again or reset your password.');
  }, [params]);

  const recordFailure = () => {
    try {
      const count = Number(sessionStorage.getItem('caesar:login-failures') || '0') + 1;
      sessionStorage.setItem('caesar:login-failures', String(count));
      if (count >= MAX_LOCAL_FAILURES) setNeedsCaptcha(true);
    } catch {
      setNeedsCaptcha(true);
    }
  };

  const onSubmit = async (event) => {
    event.preventDefault();
    setError('');
    setUnverified(false);
    setResent('');
    const emailError = validateEmail(email);
    if (emailError) return setError(emailError);
    if (!password) return setError('Enter your password.');
    if (needsCaptcha && CAPTCHA_ENABLED && !captchaToken) {
      return setError('Complete the human verification below.');
    }

    setBusy(true);
    // Defer so React commits busy=true before the auth event can re-render.
    await new Promise((resolve) => { setTimeout(resolve, 0); });
    if (needsCaptcha && CAPTCHA_ENABLED) {
      try {
        await verifyCaptchaToken(captchaToken, 'login');
      } catch (err) {
        setBusy(false);
        setError(err instanceof Error ? err.message : 'Verification failed.');
        return undefined;
      }
    }
    const { error: authError } = await signIn(normalizeEmail(email), password);
    setBusy(false);

    if (authError) {
      recordFailure();
      // Server-side failure throttle: always the same generic message.
      if (/email not confirmed/i.test(authError.message)) {
        setUnverified(true);
        return setError('This account needs email verification.');
      }
      if (/rate limit|too many/i.test(authError.message)) {
        return setError('Too many attempts. Try again in a few minutes.');
      }
      return setError(GENERIC_AUTH_ERROR);
    }
    try { sessionStorage.removeItem('caesar:login-failures'); } catch { /* ignore */ }
    navigate(next.startsWith('/') ? next : '/account', { replace: true });
  };

  return (
    <section className="container section">
      <div className="auth-wrap">
        <GlassPanel className="auth-card">
          <p className="eyebrow">Sign in</p>
          <h1>Welcome back</h1>

          <form className="form" onSubmit={onSubmit} noValidate>
            <label className="field-label">
              Email
              <input
                className="field"
                type="email"
                inputMode="email"
                autoComplete="email"
                autoCapitalize="none"
                spellCheck={false}
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                maxLength={254}
              />
            </label>
            <label className="field-label">
              Password
              <input
                className="field"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
            </label>

            {needsCaptcha && CAPTCHA_ENABLED && (
              <div>
                <span className="field-hint">Too many tries — confirm you are human.</span>
                <Turnstile action="login" onToken={setCaptchaToken} />
              </div>
            )}

            {error && <p className="error" role="alert">{error}</p>}

            {unverified && (
              <button
                type="button"
                className="btn btn--ghost btn--sm"
                onClick={async () => {
                  await resendVerification(normalizeEmail(email));
                  setResent('If this address is registered, a new verification email is on its way.');
                }}
              >
                Resend verification email
              </button>
            )}
            {resent && <p className="ok-text" role="status">{resent}</p>}

            <button type="submit" className="btn btn--solid btn--block" disabled={busy}>
              {busy ? 'Signing in…' : 'Sign in'}
            </button>
          </form>

          <div className="row" style={{ justifyContent: 'space-between' }}>
            <Link to="/forgot-password" className="btn btn--quiet btn--sm">Forgot password</Link>
            <Link to="/sign-up" className="btn btn--quiet btn--sm">Create account</Link>
          </div>
        </GlassPanel>

        <p className="muted" style={{ fontSize: 13, textAlign: 'center', margin: 0 }}>
          SeCoin balance and purchases live in your account. We never ask for card details.
        </p>
      </div>
    </section>
  );
}
