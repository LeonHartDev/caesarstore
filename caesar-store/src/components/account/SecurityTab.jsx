import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../../lib/supabase.js';
import { formatDateTime } from '../../config/site.js';
import { MIN_PASSWORD, validatePassword, passwordStrength, STRENGTH_LABELS } from '../../lib/rules.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { EmptyState, Skeleton } from '../ui/State.jsx';
import Modal from '../ui/Modal.jsx';

async function callAccountAction(body) {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session?.access_token) return { error: new Error('authentication_required') };
  const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/account-actions`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', Authorization: `Bearer ${session.access_token}` },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) return { error: new Error(data.error ?? 'request_failed'), data };
  return { error: null, data };
}

export default function SecurityTab() {
  const { user, displayName, emailVerified, signOutEverywhere, refreshProfile } = useAuth();
  const navigate = useNavigate();
  const [sessions, setSessions] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [changeOpen, setChangeOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);

  const loadSessions = useCallback(async () => {
    setError('');
    const { data, error: actionError } = await callAccountAction({ action: 'list_sessions' });
    if (actionError) {
      setError('Sessions could not load.');
      setSessions([]);
      return;
    }
    setSessions(data.sessions ?? []);
  }, []);

  useEffect(() => { loadSessions(); }, [loadSessions]);

  const revokeAll = async () => {
    setError('');
    setNotice('');
    const { error: actionError } = await signOutEverywhere();
    if (actionError) {
      setError('Sessions could not be revoked. Please try again.');
      return;
    }
    navigate('/sign-in?notice=signed_out_everywhere', { replace: true });
  };

  return (
    <>
      <div className="section-head" style={{ marginBottom: 0 }}>
        <div>
          <p className="eyebrow">Security</p>
          <h2 className="h2" style={{ fontSize: 'clamp(24px, 3vw, 34px)' }}>Password & sessions</h2>
          <p>Every change here is confirmed by the server and logged.</p>
        </div>
      </div>

      {notice && <div className="notice notice--ok" role="status">{notice}</div>}
      {error && <div className="notice notice--accent" role="alert">{error}</div>}

      <div className="panel stack">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <div>
            <h3 className="h3">Password</h3>
            <p className="muted" style={{ margin: 0, fontSize: 13 }}>
              Changing your password signs out every other device.
            </p>
          </div>
          <button type="button" className="btn btn--sm" onClick={() => setChangeOpen(true)}>Change password</button>
        </div>

        <hr className="divider" />

        <div className="row" style={{ justifyContent: 'space-between' }}>
          <div>
            <h3 className="h3">Active sessions</h3>
            <p className="muted" style={{ margin: 0, fontSize: 13 }}>
              Devices using your account right now. Revoke anything you do not recognise.
            </p>
          </div>
          <button type="button" className="btn btn--sm btn--danger" onClick={revokeAll}>Sign out everywhere</button>
        </div>

        {sessions === null && <Skeleton height={64} radius={12} />}
        {sessions?.length === 0 && <EmptyState title="No other sessions recorded" />}
        {sessions?.map((row) => (
          <div key={row.id ?? row.session_id} className="list-row">
            <div style={{ minWidth: 0 }}>
              <strong className="truncated" style={{ display: 'block', fontSize: 14 }}>
                {row.user_agent || 'Unknown device'}
              </strong>
              <span className="muted" style={{ fontSize: 12 }}>
                Started {formatDateTime(row.created_at)} · last seen {formatDateTime(row.last_seen_at)}
              </span>
            </div>
            <span className={`badge ${row.revoked_at ? '' : 'badge--ok'}`}>{row.revoked_at ? 'Revoked' : 'Active'}</span>
          </div>
        ))}
      </div>

      <div className="panel stack" style={{ borderColor: 'color-mix(in oklab, var(--danger, #c0392b) 30%, var(--line))' }}>
        <div>
          <h3 className="h3">Delete account</h3>
          <p className="muted" style={{ margin: 0, fontSize: 13 }}>
            Purchases are erased and your profile is scrubbed. This cannot be undone.
          </p>
        </div>
        <button type="button" className="btn btn--danger btn--sm" style={{ justifySelf: 'start' }} onClick={() => setDeleteOpen(true)}>
          Delete my account
        </button>
      </div>

      {changeOpen && (
        <ChangePasswordModal
          onClose={() => setChangeOpen(false)}
          onDone={() => {
            setChangeOpen(false);
            setNotice('Password changed. Other devices were signed out.');
            loadSessions();
            refreshProfile?.();
          }}
        />
      )}

      {deleteOpen && (
        <DeleteAccountModal
          email={user?.email ?? ''}
          displayName={displayName}
          onClose={() => setDeleteOpen(false)}
          onDone={() => navigate('/', { replace: true })}
        />
      )}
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
      const message = actionError.message;
      if (/pwned|breach/i.test(message)) return setError('That password appears in a public breach. Pick another.');
      if (/current_password_invalid|invalid_credentials/i.test(message)) return setError('Your current password is incorrect.');
      if (/same_password/i.test(message)) return setError('Choose a different password.');
      return setError('The password could not be changed. Please try again.');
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
          <button type="button" className="btn btn--quiet btn--sm" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn btn--solid btn--sm" disabled={busy}>{busy ? 'Saving…' : 'Update password'}</button>
        </div>
      </form>
    </Modal>
  );
}

function DeleteAccountModal({ email, displayName, onClose, onDone }) {
  const { signOut } = useAuth();
  const [typed, setTyped] = useState('');
  const [ack, setAck] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    if (!ack) return setError('Confirm that you understand this cannot be undone.');
    if (typed.trim().toLowerCase() !== email.toLowerCase()) return setError('Type your email exactly to confirm.');
    setBusy(true);
    const { error: actionError } = await callAccountAction({ action: 'delete_account', confirm: typed.trim() });
    if (actionError) {
      setBusy(false);
      return setError('The account could not be deleted. Contact support.');
    }
    await signOut();
    onDone();
    return undefined;
  };

  return (
    <Modal title="Delete account" onClose={onClose} id="delete-account">
      <p style={{ margin: 0, fontSize: 14 }}>
        <strong>{displayName}</strong>, this removes your profile, purchases and SeCoin history permanently.
        Unused balance is not refundable through this screen — contact support first.
      </p>
      <form className="form" onSubmit={submit} noValidate>
        <label className="field-label">
          Type <strong style={{ wordBreak: 'break-all' }}>{email}</strong> to confirm
          <input
            className="field"
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
            autoComplete="off"
            spellCheck={false}
          />
        </label>
        <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start', fontSize: 14 }}>
          <input type="checkbox" checked={ack} onChange={(event) => setAck(event.target.checked)} style={{ marginTop: 3 }} />
          I understand this cannot be undone.
        </label>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="row" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="btn btn--quiet btn--sm" onClick={onClose}>Keep account</button>
          <button type="submit" className="btn btn--danger btn--sm" disabled={busy}>{busy ? 'Deleting…' : 'Delete permanently'}</button>
        </div>
      </form>
    </Modal>
  );
}
