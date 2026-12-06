import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../../lib/supabase.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useAccount } from '../../context/AccountContext.jsx';
import { Skeleton } from '../ui/State.jsx';
import EmailGate from '../EmailGate.jsx';
import { validateUsername } from '../../lib/rules.js';
import { AVATAR_TYPES, AVATAR_MAX_BYTES, uploadAvatar, removeAvatar, validateAvatarFile } from '../../lib/avatar.js';
import { LOCALES, useT } from '../../lib/i18n.js';
import { useToast } from '../../hooks/useToast.js';
import Toast from '../ui/Toast.jsx';
import ThemeToggle from '../ThemeToggle.jsx';
import { useTheme } from '../../context/ThemeContext.jsx';

export default function SettingsTab() {
  const { user, profile, displayName, emailVerified, updateProfile, updateEmail, refreshProfile, locale } = useAuth();
  const { refresh: refreshAccount } = useAccount();
  const { theme, toggle } = useTheme();
  const t = useT();
  const { toast, show } = useToast();
  const [form, setForm] = useState(null);
  const [usernameState, setUsernameState] = useState({ value: '', status: 'idle', message: '' });
  const [error, setError] = useState('');
  const [ok, setOk] = useState('');
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [emailForm, setEmailForm] = useState('');
  const [emailBusy, setEmailBusy] = useState(false);
  const [emailNotice, setEmailNotice] = useState('');
  const [pendingEmail, setPendingEmail] = useState('');

  useEffect(() => {
    setForm({
      display_name: profile?.display_name ?? displayName ?? '',
      username: profile?.username ?? '',
      whatsapp: profile?.whatsapp ?? '',
      marketing_opt_in: Boolean(profile?.marketing_opt_in),
    });
  }, [profile, displayName]);

  useEffect(() => {
    const next = (form?.username ?? '').trim().toLowerCase();
    const currentUsername = (profile?.username ?? '').toLowerCase();
    if (!next) { setUsernameState({ value: next, status: 'idle', message: '' }); return undefined; }
    if (next === currentUsername) { setUsernameState({ value: next, status: 'ok', message: 'This is your current username.' }); return undefined; }
    const problem = validateUsername(next);
    if (problem) { setUsernameState({ value: next, status: 'bad', message: problem }); return undefined; }

    setUsernameState({ value: next, status: 'checking', message: 'Checking availability…' });
    let alive = true;
    const timer = setTimeout(async () => {
      const { data, error: rpcError } = await supabase.rpc('username_available', { candidate: next });
      if (!alive) return;
      if (rpcError) { setUsernameState({ value: next, status: 'idle', message: '' }); return; }
      setUsernameState(data === true
        ? { value: next, status: 'ok', message: 'Username is available.' }
        : { value: next, status: 'bad', message: 'That username is already taken.' });
    }, 350);
    return () => { alive = false; clearTimeout(timer); };
  }, [form?.username, profile?.username]);

  const save = async (event) => {
    event.preventDefault();
    setError('');
    setOk('');

    const name = form.display_name.trim();
    if (name.length < 2 || name.length > 80) return setError('Display name must be 2–80 characters.');
    const username = form.username.trim().toLowerCase();
    if (!username) return setError('Choose a username.');
    const usernameProblem = validateUsername(username);
    if (usernameProblem) return setError(usernameProblem);
    if (usernameState.value === username && usernameState.status === 'bad') return setError(usernameState.message);
    const wa = form.whatsapp.trim();
    if (wa && !/^(\+62|62|0)8[0-9]{8,11}$/.test(wa)) return setError('Use an Indonesian WhatsApp number, e.g. 08123456789.');

    setBusy(true);
    const { error: updateError } = await updateProfile({
      display_name: name,
      username,
      whatsapp: wa || null,
      marketing_opt_in: form.marketing_opt_in,
    });
    setBusy(false);
    if (updateError) {
      if (/duplicate|unique/i.test(updateError.message)) {
        setError('That username was just taken. Pick another one.');
        return undefined;
      }
      setError(`Your profile could not be saved: ${updateError.message}`);
      show('Profile could not be saved.', 'error');
      return undefined;
    }
    setOk('Profile saved.');
    show('Profile saved.');
    return undefined;
  };

  const onAvatarChange = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setError('');
    const problem = validateAvatarFile(file);
    if (problem) {
      setError(problem);
      show(problem, 'error');
      return;
    }
    setUploading(true);
    const { error: uploadError } = await uploadAvatar(user.id, file);
    setUploading(false);
    if (uploadError) {
      setError(`The image could not be uploaded: ${uploadError.message}`);
      show('Avatar upload failed.', 'error');
      return;
    }
    // The navbar avatar reads the shared profile, so refresh it in place.
    await refreshProfile();
    show('Avatar updated.');
  };

  const onAvatarRemove = async () => {
    setUploading(true);
    await removeAvatar(user.id, profile?.avatar_url);
    setUploading(false);
    await refreshProfile();
    show('Avatar removed.');
  };

  const onLocale = async (next) => {
    try { localStorage.setItem('caesar:locale', next); } catch { /* private mode */ }
    const { error: localeError } = await updateProfile({ locale: next });
    if (localeError) show('Language could not be saved.', 'error');
    else show(next === 'id' ? 'Bahasa disimpan.' : 'Language saved.');
  };

  const onThemeToggle = async (origin) => {
    const next = theme === 'dark' ? 'light' : 'dark';
    toggle(origin);
    const { error: themeError } = await updateProfile({ theme: next });
    if (themeError) show('Theme could not be saved to your profile.', 'error');
  };

  const submitEmail = async (event) => {
    event.preventDefault();
    setError('');
    setEmailNotice('');
    const next = emailForm.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(next)) return setError('Enter a valid email address.');
    if (next === user.email?.toLowerCase()) return setError('That is already your email address.');

    setEmailBusy(true);
    const { error: changeError } = await updateEmail(next);
    if (!changeError) {
      await supabase.rpc('account_note', { p_action: 'account.email_change_requested' }).catch?.(() => {});
    }
    setEmailBusy(false);
    if (changeError) {
      setError(`Email change could not start: ${changeError.message}`);
      show('Email change failed.', 'error');
      return undefined;
    }
    // Supabase keeps the old address active until the new one is confirmed.
    setPendingEmail(next);
    setEmailForm('');
    setEmailNotice(`Confirmation sent to ${next}. Your current email stays active until you confirm.`);
    show('Confirmation email sent.');
    return undefined;
  };

  if (!form) return <Skeleton height={220} radius={16} />;
  const avatar = profile?.avatar_url ?? null;

  return (
    <>
      <div className="section-head" style={{ marginBottom: 0 }}>
        <div>
          <p className="eyebrow">{t('account.settings')}</p>
          <h2 className="h2" style={{ fontSize: 'clamp(24px, 3vw, 34px)' }}>{t('settings.title')}</h2>
          <p>Only the fields below are editable. Roles and balances are managed server-side.</p>
        </div>
      </div>

      {!emailVerified && <EmailGate />}
      {ok && <div className="notice notice--ok" role="status">{ok}</div>}
      {error && <div className="notice notice--accent" role="alert">{error}</div>}

      <div className="panel stack">
        <form className="form" onSubmit={save} noValidate>
          <label className="field-label">
            {t('settings.displayName')}
            <input
              className="field"
              value={form.display_name}
              maxLength={80}
              autoComplete="nickname"
              onChange={(event) => setForm((prev) => ({ ...prev, display_name: event.target.value }))}
            />
            <span className="field-hint">Shown on reviews and in the navbar.</span>
          </label>

          <label className="field-label">
            {t('settings.username')}
            <input
              className="field"
              value={form.username}
              maxLength={20}
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              onChange={(event) => setForm((prev) => ({ ...prev, username: event.target.value.toLowerCase() }))}
            />
            <span className={`field-hint ${usernameState.status === 'bad' ? 'error' : usernameState.status === 'ok' ? 'ok-text-hint' : ''}`} aria-live="polite">
              {usernameState.message || '3–20 characters: lowercase letters, numbers or underscores.'}
            </span>
          </label>

          <label className="field-label">
            {t('settings.whatsapp')}
            <input
              className="field"
              inputMode="tel"
              autoComplete="tel"
              placeholder="08123456789"
              value={form.whatsapp}
              maxLength={16}
              onChange={(event) => setForm((prev) => ({ ...prev, whatsapp: event.target.value }))}
            />
            <span className="field-hint">Only used for order support, never published.</span>
          </label>

          <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start', fontSize: 14 }}>
            <input
              type="checkbox"
              checked={form.marketing_opt_in}
              onChange={(event) => setForm((prev) => ({ ...prev, marketing_opt_in: event.target.checked }))}
              style={{ marginTop: 3 }}
            />
            Email me about new prompt packs (at most once a month).
          </label>

          <button type="submit" className="btn btn--solid btn--sm" style={{ justifySelf: 'start' }} disabled={busy} aria-busy={busy}>
            {busy ? t('settings.saving') : t('settings.save')}
          </button>
        </form>

        <hr className="divider" />

        <form className="form" onSubmit={submitEmail} noValidate>
          <label className="field-label">
            {t('settings.email')}
            <input className="field" value={user.email ?? ''} disabled aria-describedby="email-current" />
            <span className="field-hint" id="email-current">{t('settings.emailHint')}</span>
          </label>
          {emailNotice && <p className="ok-text" role="status">{emailNotice}</p>}
          <label className="field-label">
            New email address
            <input
              className="field"
              type="email"
              inputMode="email"
              autoComplete="email"
              autoCapitalize="none"
              value={emailForm}
              onChange={(event) => setEmailForm(event.target.value)}
              placeholder={pendingEmail || 'you@example.com'}
            />
          </label>
          <button type="submit" className="btn btn--sm" style={{ justifySelf: 'start' }} disabled={emailBusy || !emailForm.trim()} aria-busy={emailBusy}>
            {emailBusy ? 'Sending…' : t('settings.changeEmail')}
          </button>
        </form>

        <hr className="divider" />

        <div className="row" style={{ justifyContent: 'space-between' }}>
          <div>
            <h3 className="h3">{t('settings.avatar')}</h3>
            <p className="muted" style={{ margin: 0, fontSize: 13 }}>{t('settings.avatarHint')}</p>
          </div>
          <div className="row" style={{ gap: 8 }}>
            <span className="identity-avatar" style={{ width: 48, height: 48 }}>
              {avatar ? <img src={avatar} alt="" /> : (displayName || 'A').slice(0, 1).toUpperCase()}
            </span>
            <label className="btn btn--sm" style={{ cursor: uploading ? 'progress' : 'pointer' }}>
              {uploading ? t('settings.uploading') : t('settings.changeAvatar')}
              <input
                type="file"
                accept={AVATAR_TYPES.join(',')}
                onChange={onAvatarChange}
                hidden
                disabled={uploading}
              />
            </label>
            {avatar && (
              <button type="button" className="btn btn--quiet btn--sm" onClick={onAvatarRemove} disabled={uploading}>
                {t('settings.removeAvatar')}
              </button>
            )}
          </div>
        </div>
        <p className="field-hint" style={{ margin: 0 }}>Max {Math.round(AVATAR_MAX_BYTES / 1024 / 1024)} MB · JPG, PNG, WebP.</p>
      </div>

      <div className="panel stack">
        <div>
          <h3 className="h3">{t('settings.language')}</h3>
          <p className="muted" style={{ margin: 0, fontSize: 13 }}>{t('settings.languageHint')}</p>
        </div>
        <div className="chip-row">
          {LOCALES.map((item) => (
            <button
              key={item.id}
              type="button"
              className="chip"
              aria-pressed={locale === item.id}
              onClick={() => onLocale(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>

        <hr className="divider" />

        <div className="row" style={{ justifyContent: 'space-between' }}>
          <div>
            <h3 className="h3">{t('settings.theme')}</h3>
            <p className="muted" style={{ margin: 0, fontSize: 13 }}>{t('settings.themeHint')}</p>
          </div>
          <div className="row" style={{ gap: 8 }}>
            <span className="mono" style={{ fontSize: 12 }}>{theme === 'dark' ? 'Dark' : 'Light'}</span>
            <ThemeToggle onToggle={onThemeToggle} />
          </div>
        </div>
      </div>

      <p className="muted" style={{ fontSize: 13, margin: 0 }}>
        Need to remove data or close the account? Head to <Link to="/account/security">Security</Link>.
      </p>

      <Toast toast={toast} onClose={() => {}} />
    </>
  );
}
