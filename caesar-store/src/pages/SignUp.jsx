import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion, useReducedMotion } from 'framer-motion';
import { useAuth } from '../context/AuthContext.jsx';
import { supabase } from '../lib/supabase.js';
import {
  MIN_PASSWORD, normalizeEmail, validateEmail, validateUsername, validatePassword,
  passwordStrength, STRENGTH_LABELS,
} from '../lib/rules.js';
import Turnstile from '../components/Turnstile.jsx';
import GlassPanel from '../components/GlassPanel.jsx';
import Modal from '../components/ui/Modal.jsx';
import { CAPTCHA_ENABLED, verifyCaptchaToken } from '../lib/captcha.js';

const SHAKE = { x: [0, -6, 6, -4, 4, 0] };

function Field({ id, label, error, hint, children }) {
  const reduce = useReducedMotion();
  return (
    <motion.div key={error || 'ok'} animate={error && !reduce ? SHAKE : undefined} transition={{ duration: 0.3 }} className="field-label">
      <label htmlFor={id}>{label}</label>
      {children}
      {hint && !error && <span className="field-hint">{hint}</span>}
      {error && <span className="error" role="alert">{error}</span>}
    </motion.div>
  );
}

export default function SignUp() {
  const { user, ready, signUp } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ email: '', username: '', password: '', confirm: '', terms: false, website: '' });
  const [errors, setErrors] = useState({});
  const [usernameState, setUsernameState] = useState('idle');
  const [captchaToken, setCaptchaToken] = useState(null);
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);
  const [showTerms, setShowTerms] = useState(false);
  const usernameTimer = useRef(null);

  useEffect(() => {
    const value = form.username.trim().toLowerCase();
    if (!value || validateUsername(value)) {
      setUsernameState('idle');
      return undefined;
    }
    setUsernameState('checking');
    clearTimeout(usernameTimer.current);
    usernameTimer.current = setTimeout(async () => {
      const { data, error } = await supabase.rpc('username_available', { candidate: value });
      if (error) return setUsernameState('idle');
      setUsernameState(data ? 'ok' : 'taken');
    }, 400);
    return () => clearTimeout(usernameTimer.current);
  }, [form.username]);

  useEffect(() => {
    if (ready && user) navigate('/account', { replace: true });
  }, [ready, user, navigate]);

  const update = (key) => (event) => {
    const value = event.target.type === 'checkbox' ? event.target.checked : event.target.value;
    setForm((prev) => ({ ...prev, [key]: value }));
    setErrors((prev) => ({ ...prev, [key]: undefined }));
  };

  const validate = () => {
    const next = {
      email: validateEmail(form.email),
      username: validateUsername(form.username.trim().toLowerCase()),
      password: validatePassword(form.password),
      confirm: form.password !== form.confirm ? 'Passwords do not match.' : '',
      terms: form.terms ? '' : 'Accept the terms and privacy policy to continue.',
      captcha: CAPTCHA_ENABLED && !captchaToken ? 'Complete the human verification.' : '',
    };
    if (!next.username && usernameState === 'taken') next.username = 'That username is already taken.';
    Object.keys(next).forEach((key) => { if (!next[key]) delete next[key]; });
    return next;
  };

  const onSubmit = async (event) => {
    event.preventDefault();
    setFormError('');
    // Honeypot: silently succeed for bots.
    if (form.website) return navigate('/verify-email', { replace: true });

    const nextErrors = validate();
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) return undefined;

    setBusy(true);
    if (CAPTCHA_ENABLED) {
      try {
        await verifyCaptchaToken(captchaToken, 'signup');
      } catch (err) {
        setBusy(false);
        setFormError(err instanceof Error ? err.message : 'Verification failed.');
        return undefined;
      }
    }
    const { error } = await signUp(
      normalizeEmail(form.email),
      form.password,
      form.username.trim().toLowerCase(),
    );
    setBusy(false);

    if (error) {
      const message = error.message ?? '';
      if (/invalid_username/i.test(message)) return setErrors({ username: 'Username is not valid.' });
      if (/duplicate key|profiles_username_key/i.test(message)) return setErrors({ username: 'That username is already taken.' });
      if (/rate limit|too many/i.test(message)) return setFormError('Too many attempts. Please wait a few minutes.');
      if (/weak|password/i.test(message)) return setErrors({ password: `Use at least ${MIN_PASSWORD} characters with mixed case.` });
      // Generic: never confirm whether an address exists.
      return navigate('/verify-email', { replace: true });
    }

    navigate('/verify-email', { replace: true, state: { email: normalizeEmail(form.email) } });
    return undefined;
  };

  const strength = passwordStrength(form.password);

  return (
    <section className="container section">
      <div className="auth-wrap">
        <GlassPanel className="auth-card">
          <p className="eyebrow">Create account</p>
          <h1>Join Caêsâr</h1>
          <p className="muted" style={{ margin: 0, fontSize: 14 }}>
            One account for your SeCoin balance, purchases and downloads.
          </p>

          <form className="form" onSubmit={onSubmit} noValidate>
            <Field id="email" label="Email" error={errors.email} hint="We send one verification link here.">
              <input
                id="email"
                className="field"
                type="email"
                inputMode="email"
                autoComplete="email"
                autoCapitalize="none"
                spellCheck={false}
                value={form.email}
                onChange={update('email')}
                maxLength={254}
              />
            </Field>

            <Field
              id="username"
              label="Username"
              error={errors.username}
              hint={usernameState === 'checking' ? 'Checking availability…'
                : usernameState === 'ok' ? 'Username is available.'
                  : usernameState === 'taken' ? '' : '3–20 characters: lowercase, numbers, underscore.'}
            >
              <input
                id="username"
                className="field"
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                value={form.username}
                onChange={update('username')}
                maxLength={20}
              />
            </Field>

            <Field id="password" label={`Password (min ${MIN_PASSWORD})`} error={errors.password}>
              <input
                id="password"
                className="field"
                type="password"
                autoComplete="new-password"
                value={form.password}
                onChange={update('password')}
              />
              <div className="strength" aria-hidden="true">
                {[0, 1, 2, 3].map((index) => (
                  <span
                    key={index}
                    className={index < strength ? `on${strength <= 1 ? ' weak' : ''}` : ''}
                  />
                ))}
              </div>
              {form.password && (
                <span className="field-hint" aria-live="polite">Strength: {STRENGTH_LABELS[strength]}</span>
              )}
            </Field>

            <Field id="confirm" label="Repeat password" error={errors.confirm}>
              <input
                id="confirm"
                className="field"
                type="password"
                autoComplete="new-password"
                value={form.confirm}
                onChange={update('confirm')}
              />
            </Field>

            {CAPTCHA_ENABLED && (
              <div>
                <Turnstile action="signup" onToken={setCaptchaToken} />
                {errors.captcha && <span className="error" role="alert">{errors.captcha}</span>}
              </div>
            )}

            <div className="stack" style={{ gap: 4 }}>
              <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start', fontSize: 14 }}>
                <input type="checkbox" checked={form.terms} onChange={update('terms')} style={{ marginTop: 3 }} />
                <span>
                  I agree to the{' '}
                  <button type="button" className="btn btn--quiet btn--sm" style={{ display: 'inline', padding: 0, minHeight: 0 }} onClick={() => setShowTerms(true)}>
                    terms and privacy policy
                  </button>.
                </span>
              </label>
              {errors.terms && <span className="error" role="alert">{errors.terms}</span>}
            </div>

            <div aria-hidden="true" style={{ position: 'absolute', left: -9999, width: 0, height: 0, overflow: 'hidden' }}>
              <label>Website<input name="website" tabIndex={-1} autoComplete="off" value={form.website} onChange={update('website')} /></label>
            </div>

            {formError && <p className="error" role="alert">{formError}</p>}

            <button type="submit" className="btn btn--solid btn--block" disabled={busy}>
              {busy ? 'Creating account…' : 'Create account'}
            </button>
          </form>

          <p className="muted" style={{ margin: 0, fontSize: 13 }}>
            Already registered? <Link to="/sign-in">Sign in</Link>
          </p>
        </GlassPanel>
        <p className="muted" style={{ fontSize: 12, textAlign: 'center', margin: 0 }}>
          Passwords are checked against known breach lists. Verification links expire and work once.
        </p>
      </div>

      {showTerms && (
        <Modal title="Terms & privacy" onClose={() => setShowTerms(false)} id="terms">
          <p style={{ margin: 0, fontSize: 14 }}>
            Digital prompts are licensed for personal and commercial use. Payments are processed in SeCoin;
            balances are non-transferable and refunds happen only through support. We store your email,
            username and purchase history to run the store. You can delete your account at any time from
            Security settings.
          </p>
          <p className="muted" style={{ margin: 0, fontSize: 13 }}>
            Full documents: <Link to="/terms">Terms</Link> · <Link to="/privacy">Privacy</Link>
          </p>
        </Modal>
      )}
    </section>
  );
}
