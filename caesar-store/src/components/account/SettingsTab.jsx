import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../../lib/supabase.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { Skeleton } from '../ui/State.jsx';
import EmailGate from '../EmailGate.jsx';

const AVATAR_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const AVATAR_MAX = 2 * 1024 * 1024;

export default function SettingsTab() {
  const { user, profile, displayName, emailVerified, refreshProfile } = useAuth();
  const [form, setForm] = useState(null);
  const [error, setError] = useState('');
  const [ok, setOk] = useState('');
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    setForm({
      display_name: profile?.display_name ?? displayName ?? '',
      whatsapp: profile?.whatsapp ?? '',
      marketing_opt_in: Boolean(profile?.marketing_opt_in),
    });
  }, [profile, displayName]);

  const save = async (event) => {
    event.preventDefault();
    setError('');
    setOk('');
    const name = form.display_name.trim();
    if (name.length < 2 || name.length > 80) return setError('Display name must be 2–80 characters.');
    const wa = form.whatsapp.trim();
    if (wa && !/^(\+62|62|0)8[0-9]{8,11}$/.test(wa)) return setError('Use an Indonesian WhatsApp number, e.g. 08123456789.');

    setBusy(true);
    const { error: updateError } = await supabase
      .from('profiles')
      .update({
        display_name: name,
        whatsapp: wa || null,
        marketing_opt_in: form.marketing_opt_in,
      })
      .eq('id', user.id);
    setBusy(false);
    if (updateError) return setError('Your profile could not be saved.');
    await refreshProfile?.();
    setOk('Profile saved.');
    return undefined;
  };

  const uploadAvatar = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setError('');
    setOk('');
    if (!AVATAR_TYPES.includes(file.type)) return setError('Use a JPG, PNG or WebP image.');
    if (file.size > AVATAR_MAX) return setError('Keep the image under 2 MB.');

    setUploading(true);
    const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
    const path = `${user.id}/avatar-${Date.now()}.${ext}`;
    const { error: uploadError } = await supabase.storage
      .from('avatars')
      .upload(path, file, { contentType: file.type, upsert: true, cacheControl: '3600' });
    if (uploadError) {
      setUploading(false);
      return setError('The image could not be uploaded.');
    }
    const { data } = supabase.storage.from('avatars').getPublicUrl(path);
    const { error: saveError } = await supabase
      .from('profiles')
      .update({ avatar_url: data.publicUrl })
      .eq('id', user.id);
    setUploading(false);
    if (saveError) return setError('The image uploaded but could not be linked to your profile.');
    await refreshProfile?.();
    setOk('Avatar updated.');
    return undefined;
  };

  if (!form) return <Skeleton height={220} radius={16} />;

  return (
    <>
      <div className="section-head" style={{ marginBottom: 0 }}>
        <div>
          <p className="eyebrow">Settings</p>
          <h2 className="h2" style={{ fontSize: 'clamp(24px, 3vw, 34px)' }}>Profile</h2>
          <p>Only the fields below are editable. Roles and balances are managed server-side.</p>
        </div>
      </div>

      {!emailVerified && <EmailGate />}
      {ok && <div className="notice notice--ok" role="status">{ok}</div>}
      {error && <div className="notice notice--accent" role="alert">{error}</div>}

      <div className="panel stack">
        <form className="form" onSubmit={save} noValidate>
          <label className="field-label">
            Display name
            <input
              className="field"
              value={form.display_name}
              maxLength={80}
              onChange={(event) => setForm((prev) => ({ ...prev, display_name: event.target.value }))}
            />
            <span className="field-hint">Shown on reviews and the navbar.</span>
          </label>
          <label className="field-label">
            Email
            <input className="field" value={user.email} disabled aria-describedby="email-locked" />
            <span className="field-hint" id="email-locked">Email changes need support to keep purchases safe.</span>
          </label>
          <label className="field-label">
            WhatsApp (optional)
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
          <button type="submit" className="btn btn--solid btn--sm" style={{ justifySelf: 'start' }} disabled={busy}>
            {busy ? 'Saving…' : 'Save profile'}
          </button>
        </form>

        <hr className="divider" />

        <div className="row" style={{ justifyContent: 'space-between' }}>
          <div>
            <h3 className="h3">Avatar</h3>
            <p className="muted" style={{ margin: 0, fontSize: 13 }}>JPG, PNG or WebP up to 2 MB.</p>
          </div>
          <label className="btn btn--sm" style={{ cursor: 'pointer' }}>
            {uploading ? 'Uploading…' : 'Change avatar'}
            <input type="file" accept="image/jpeg,image/png,image/webp" onChange={uploadAvatar} hidden disabled={uploading} />
          </label>
        </div>
      </div>

      <p className="muted" style={{ fontSize: 13, margin: 0 }}>
        Need to remove data or close the account? Head to <Link to="/account/security">Security</Link>.
      </p>
    </>
  );
}
