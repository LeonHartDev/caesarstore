import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../../lib/supabase.js';
import { formatDateTime } from '../../config/site.js';
import { MIN_PASSWORD, validatePassword, passwordStrength, STRENGTH_LABELS } from '../../lib/rules.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useAccount } from '../../context/AccountContext.jsx';
import { EmptyState, Skeleton } from '../ui/State.jsx';
import Modal from '../ui/Modal.jsx';
import { useT } from '../../lib/i18n.js';
import { getCaptchaProof } from '../../lib/captcha.js';
import { useToast } from '../../hooks/useToast.js';
import Toast from '../ui/Toast.jsx';

async function callAccountAction(body) {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session?.access_token) return { error: new Error('authentication_required') };
  let res;
  try {
    res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/account-actions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', Authorization: `Bearer ${session.access_token}` },
      body: JSON.stringify(body),
    });
  } catch (networkError) {
    return { error: new Error(`network:${networkError.message}`) };
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) return { error: new Error(data.error ?? `http_${res.status}`), data };
  return { error: null, data };
}

function explainActionError(error) {
  const message = error?.message ?? '';
  if (/network:/.test(message)) return 'We could not reach the server. Check your connection and try again.';
  if (/current_password_incorrect/.test(message)) return 'Your current password is incorrect.';
  if (/current_password_required/.test(message)) return 'Enter your current password.';
  if (/rate_limited/.test(message)) return 'Too many attempts. Wait a few minutes, then retry.';
  if (/pwned/.test(message)) return 'That password appears in a public breach. Pick another.';
  if (/Password must be at least 10/.test(message)) return 'Use at least 10 characters.';
  if (/captcha_failed/.test(message)) return 'Human verification failed. Please retry.';
  if (/confirmation_required/.test(message)) return 'Type DELETE exactly to confirm.';
  if (/invalid_token/.test(message)) return 'Please sign in again.';
  return `The request failed (${message || 'unknown error'}). Please try again.`;
}

function describeSessionDevice(userAgent) {
  if (!userAgent || typeof userAgent !== 'string') return null;
  let browser = '';
  if (/Edg(?:A|iOS)?\//i.test(userAgent)) browser = 'Edge';
  else if (/OPR\/|Opera/i.test(userAgent)) browser = 'Opera';
  else if (/SamsungBrowser\//i.test(userAgent)) browser = 'Samsung Internet';
  else if (/Firefox\/|FxiOS\//i.test(userAgent)) browser = 'Firefox';
  else if (/Chrome\/|CriOS\//i.test(userAgent)) browser = 'Chrome';
  else if (/Safari\//i.test(userAgent)) browser = 'Safari';

  let os = '';
  if (/iPhone/i.test(userAgent)) os = 'iPhone';
  else if (/iPad/i.test(userAgent)) os = 'iPad';
  else if (/Android/i.test(userAgent)) os = 'Android';
  else if (/Windows/i.test(userAgent)) os = 'Windows';
  else if (/CrOS/i.test(userAgent)) os = 'ChromeOS';
  else if (/Macintosh|Mac OS X/i.test(userAgent)) os = 'macOS';
  else if (/Linux/i.test(userAgent)) os = 'Linux';

  if (browser && os) return `${browser} · ${os}`;
  return browser || os || null;
}

export default function SecurityTab() {
  const { user, emailVerified, signOut, signOutEverywhere, refreshProfile } = useAuth();
  const { refresh: refreshAccount } = useAccount();
  const t = useT();
  const navigate = useNavigate();
  const { toast, show } = useToast();
  const [sessions, setSessions] = useState(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [changeOpen, setChangeOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [pendingDeletion, setPendingDeletion] = useState(null);
  const [revoking, setRevoking] = useState(false);

  // Reads the caller's own rows straight from auth.sessions through a
  // security-definer RPC; no token ever reaches the browser.
  const loadSessions = useCallback(async () => {
    setError('');
    const { data, error: rpcError } = await supabase.rpc('account_sessions');
    if (rpcError) {
      setError('Your sessions could not be loaded. Refresh to try again.');
      setSessions([]);
      return;
    }
    setSessions((data ?? []).map((row) => ({
      id: row.id,
      user_agent: row.user_agent,
      created_at: row.created_at,
      last_seen_at: row.updated_at ?? row.created_at,
      revoked_at: null,
    })));
  }, []);

  const loadDeletion = useCallback(async () => {
    const { data, error: stateError } = await supabase.rpc('account_deletion_state');
    if (stateError) return;
    if (data?.pending) setPendingDeletion(data);
    else setPendingDeletion(null);
  }, []);

  useEffect(() => { loadSessions(); loadDeletion(); }, [loadSessions, loadDeletion]);

  const revokeAll = async () => {
    setError('');
    setNotice('');
    setRevoking(true);
    const { error: actionError } = await signOutEverywhere();
    setRevoking(false);
    if (actionError) {
      setError(`Sessions could not be revoked: ${actionError.message}`);
      show('Could not sign out other devices.', 'error');
      return;
    }
    try {
      await supabase.auth.signOut();
    } catch { /* already signed out */ }
    try {
      localStorage.removeItem('caesar-auth');
    } catch { /* private mode */ }
    navigate('/sign-in?notice=signed_out_everywhere', { replace: true });
  };

  const undoDeletion = async () => {
    const { error: cancelError } = await supabase.rpc('cancel_account_deletion');
    if (cancelError) {
      show('Could not cancel the deletion. Contact support immediately.', 'error');
      return;
    }
    setPendingDeletion(null);
    show('Account restored.');
    refreshProfile?.();
  };

  return (
    <>
      <div className="section-head" style={{ marginBottom: 0 }}>
        <div>
          <p className="eyebrow">{t('account.security')}</p>
          <h2 className="h2" style={{ fontSize: 'clamp(24px, 3vw, 34px)' }}>Password & sessions</h2>
          <p>Every change here is confirmed by the server and logged.</p>
        </div>
      </div>

      {!emailVerified && (
        <div className="notice notice--accent" role="status">
          Your email is not verified yet. Verify it to unlock purchases and top-ups.
        </div>
      )}
      {pendingDeletion && (
        <div className="notice notice--accent" role="alert">
          <div>
            <strong>Deletion scheduled</strong>
            <span className="muted">
              Your account will be erased on {formatDateTime(pendingDeletion.delete_after)} unless you cancel.
            </span>
            <div style={{ marginTop: 8 }}>
              <button type="button" className="btn btn--sm btn--solid" onClick={undoDeletion}>Cancel deletion</button>
            </div>
          </div>
        </div>
      )}
      {notice && <div className="notice notice--ok" role="status">{notice}</div>}
      {error && <div className="notice notice--accent" role="alert">{error}</div>}

      <div className="panel stack">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <div>
            <h3 className="h3">{t('security.password')}</h3>
            <p className="muted" style={{ margin: 0, fontSize: 13 }}>
              Changing your password signs out every other device.
            </p>
          </div>
          <button type="button" className="btn btn--sm" onClick={() => setChangeOpen(true)}>{t('security.changePassword')}</button>
        </div>

        <hr className="divider" />

        <div className="session-head">
          <div>
            <h3 className="h3">Sessions</h3>
            <p className="muted" style={{ margin: 0, fontSize: 13 }}>{t('security.sessionsHint')}</p>
          </div>
          <div className="session-actions">
            <button type="button" className="btn btn--quiet btn--sm" onClick={loadSessions}>Refresh</button>
            <button type="button" className="btn btn--sm btn--danger" onClick={revokeAll} disabled={revoking} aria-busy={revoking}>
              {revoking ? 'Signing out…' : t('security.signOutEverywhere')}
            </button>
          </div>
        </div>

        {sessions === null && <Skeleton height={64} radius={12} />}
        {sessions?.length === 0 && <EmptyState title="No sessions recorded yet">A row appears here after your next sign-in.</EmptyState>}
        {sessions?.length > 0 && (
          <div className="session-list" role="list">
            {sessions.map((row) => {
              const rawAgent = row.user_agent?.trim() || 'Unknown device';
              const deviceLabel = describeSessionDevice(row.user_agent);
              return (
                <div key={row.id ?? row.session_id} className="session-row" role="listitem">
                  <div className="session-meta">
                    <strong className="session-device" title={rawAgent}>
                      {deviceLabel || rawAgent}
                    </strong>
                    {deviceLabel && (
                      <span className="session-agent truncated" title={rawAgent}>
                        {rawAgent}
                      </span>
                    )}
                    <span className="session-times">
                      {row.created_at ? `First seen ${formatDateTime(row.created_at)} · last seen ${formatDateTime(row.last_seen_at)}` : 'Recorded session'}
                    </span>
                  </div>
                  <span className={`badge ${row.revoked_at ? '' : 'badge--ok'}`}>{row.revoked_at ? 'Revoked' : 'Active'}</span>
                </div>
              );
            })}
          </div>
        )}

        <hr className="divider" />

        <div className="row" style={{ justifyContent: 'space-between' }}>
          <div>
            <h3 className="h3">Sign out</h3>
            <p className="muted" style={{ margin: 0, fontSize: 13 }}>Ends this session only and returns you to the sign-in page.</p>
          </div>
          <button
            type="button"
            className="btn btn--sm"
            onClick={async () => {
              await signOut();
              navigate('/sign-in', { replace: true });
            }}
          >
            {t('account.signOut')}
          </button>
        </div>
      </div>

      <div className="panel stack danger-zone">
        <div>
          <p className="eyebrow">{t('security.danger')}</p>
          <h3 className="h3">{t('security.delete')}</h3>
          <p className="muted" style={{ margin: 0, fontSize: 13 }}>
            {t('security.deleteHint')} Deletion runs after a 15 minute window so you can undo it.
          </p>
        </div>
        <button type="button" className="btn btn--danger btn--sm" style={{ justifySelf: 'start' }} onClick={() => setDeleteOpen(true)}>
          {t('security.delete')}
        </button>
      </div>

      {changeOpen && (
        <ChangePasswordModal
          onClose={() => setChangeOpen(false)}
          onDone={() => {
            setChangeOpen(false);
            setNotice('Password changed. Other devices were signed out.');
            show('Password changed.');
            loadSessions();
            refreshProfile?.();
          }}
        />
      )}

      {deleteOpen && (
        <DeleteAccountModal
          email={user?.email ?? ''}
          onClose={() => setDeleteOpen(false)}
          onDone={(scheduledFor) => {
            setDeleteOpen(false);
            setPendingDeletion({ pending: true, delete_after: scheduledFor });
            show('Deletion scheduled. You have 15 minutes to undo.');
            refreshAccount?.();
            refreshProfile?.();
          }}
        />
      )}

      <Toast toast={toast} onClose={() => {}} />
    </>
  );
}

function ChangePasswordModal({ onClose, onDone }) {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    if (!current) return setError('Enter your current password.');
    const problem = validatePassword(next);
    if (problem) return setError(problem);
    if (next !== confirm) return setError('New passwords do not match.');
    if (next === current) return setError('Choose a password you have not used here.');

    setBusy(true);
    const { error: actionError } = await callAccountAction({
      action: 'change_password',
      current_password: current,
      new_password: next,
    });
    setBusy(false);
    if (actionError) {
      setError(explainActionError(actionError));
      return undefined;
    }
    onDone();
    return undefined;
  };

  const strength = passwordStrength(next);

  return (
    <Modal title="Change password" onClose={onClose} id="change-password">
      <form className="form" onSubmit={submit} noValidate>
        <label className="field-label">
          Current password
          <input className="field" type="password" autoComplete="current-password" value={current} onChange={(event) => setCurrent(event.target.value)} />
        </label>
        <label className="field-label">
          New password (min {MIN_PASSWORD})
          <input className="field" type="password" autoComplete="new-password" value={next} onChange={(event) => setNext(event.target.value)} />
          <div className="strength" aria-hidden="true">
            {[0, 1, 2, 3].map((index) => (
              <span key={index} className={index < strength ? `on${strength <= 1 ? ' weak' : ''}` : ''} />
            ))}
          </div>
          <span className="field-hint" aria-live="polite">Strength: {STRENGTH_LABELS[strength]}</span>
        </label>
        <label className="field-label">
          Repeat new password
          <input className="field" type="password" autoComplete="new-password" value={confirm} onChange={(event) => setConfirm(event.target.value)} />
        </label>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="row" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="btn btn--quiet btn--sm" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="submit" className="btn btn--solid btn--sm" disabled={busy} aria-busy={busy}>{busy ? 'Saving…' : 'Update password'}</button>
        </div>
      </form>
    </Modal>
  );
}

function DeleteAccountModal({ email, onClose, onDone }) {
  const [password, setPassword] = useState('');
  const [typed, setTyped] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    if (!password) return setError('Enter your current password.');
    if (typed.trim() !== 'DELETE') return setError('Type DELETE exactly (all caps).');

    setBusy(true);
    let captchaToken = '';
    try {
      // No site key means no widget: the server still requires the typed
      // confirmation plus the current password for this action.
      captchaToken = (await getCaptchaProof('delete')) ?? '';
    } catch (captchaError) {
      setBusy(false);
      setError(captchaError instanceof Error ? captchaError.message : 'Verification failed.');
      return undefined;
    }

    const { data, error: actionError } = await callAccountAction({
      action: 'delete_account',
      password,
      confirmation: 'DELETE',
      captcha: captchaToken,
    });
    setBusy(false);
    if (actionError) {
      setError(explainActionError(actionError));
      return undefined;
    }
    onDone(data?.scheduled_for ?? null);
    return undefined;
  };

  return (
    <Modal title="Delete account" onClose={onClose} id="delete-account">
      <div className="notice notice--accent" role="note">
        <div>
          <strong>You are about to close {email}</strong>
          <span className="muted">
            Deleting removes your profile, avatar, library and wishlist, and you will lose access to the account
            for good. Your remaining SeCoin cannot be refunded through this screen — contact support first.
            Purchase history is kept anonymously for accounting.
          </span>
        </div>
      </div>
      <form className="form" onSubmit={submit} noValidate>
        <label className="field-label">
          Current password
          <input
            className="field"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </label>
        <label className="field-label">
          Type <strong>DELETE</strong> to confirm
          <input
            className="field"
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
            autoComplete="off"
            spellCheck={false}
            placeholder="DELETE"
          />
        </label>
        {error && <p className="error" role="alert">{error}</p>}
        <p className="field-hint" style={{ margin: 0 }}>
          You have 15 minutes after this to undo from the Security tab.
        </p>
        <div className="row" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="btn btn--quiet btn--sm" onClick={onClose} disabled={busy}>Keep account</button>
          <button type="submit" className="btn btn--danger btn--sm" disabled={busy} aria-busy={busy}>
            {busy ? 'Scheduling…' : 'Schedule deletion'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
