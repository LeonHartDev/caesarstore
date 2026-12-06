import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';

const COOLDOWN_SECONDS = 60;
const MAX_PER_HOUR = 5;
const STORAGE_KEY = 'caesar:resend-log';

function recentSends() {
  try {
    const list = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]');
    const cutoff = Date.now() - 60 * 60 * 1000;
    return Array.isArray(list) ? list.filter((t) => t > cutoff) : [];
  } catch {
    return [];
  }
}

/**
 * Shown instead of Buy / Top up buttons when the signed-in user has not verified
 * their email. The banner is UX only — the database refuses unverified purchases
 * (secoin_checkout / secoin_topup_request call assert_confirmed_email()).
 */
export default function EmailGate({ children, compact = false }) {
  const { user, emailVerified, resendVerification } = useAuth();
  const [left, setLeft] = useState(0);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);

  useEffect(() => {
    const log = recentSends();
    if (!log.length) return;
    const elapsed = Math.floor((Date.now() - log[log.length - 1]) / 1000);
    setLeft(Math.max(0, COOLDOWN_SECONDS - elapsed));
  }, []);

  useEffect(() => {
    if (left <= 0) return undefined;
    const timer = setTimeout(() => setLeft((v) => v - 1), 1000);
    return () => clearTimeout(timer);
  }, [left]);

  if (emailVerified) return children ?? null;

  const resend = async () => {
    setError('');
    setMessage('');
    const log = recentSends();
    if (log.length >= MAX_PER_HOUR) {
      setError('You have requested 5 emails in the last hour. Please wait before trying again.');
      return;
    }
    if (!user?.email) {
      setError('Sign in again to resend the verification email.');
      return;
    }
    setSending(true);
    const { error: sendError } = await resendVerification(user.email);
    setSending(false);
    if (sendError) {
      // Never reveal whether the address exists.
      setMessage('If this email is registered, a new verification link is on its way.');
      return;
    }
    const next = [...recentSends(), Date.now()];
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    setLeft(COOLDOWN_SECONDS);
    setMessage('Verification email sent. Check your inbox and spam folder.');
  };

  return (
    <div className="gate-banner" role="status">
      <strong>Verify your email to buy</strong>
      {!compact && (
        <p>
          We sent a link to <strong>{user?.email ?? 'your inbox'}</strong>. Purchases and top-ups unlock
          once the address is confirmed.
        </p>
      )}
      <div className="row">
        <button type="button" className="btn btn--sm" onClick={resend} disabled={sending || left > 0}>
          {left > 0 ? `Resend in ${left}s` : sending ? 'Sending…' : 'Resend verification email'}
        </button>
        <Link to="/verify-email" className="btn btn--quiet btn--sm">How this works</Link>
      </div>
      {message && <p className="ok-text" role="status">{message}</p>}
      {error && <p className="error" role="alert">{error}</p>}
    </div>
  );
}
