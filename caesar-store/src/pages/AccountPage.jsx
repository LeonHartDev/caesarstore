import { useEffect, useState } from 'react';
import { Link, Navigate, useLocation, useSearchParams } from 'react-router-dom';
import Panel from '../components/Panel.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useTheme } from '../context/ThemeContext.jsx';
import { supabase } from '../lib/supabase.js';
import { rupiah, waLink } from '../config/contact.js';
import { MIN_PASSWORD } from '../lib/authRules.js';
import { BadgeList } from '../components/Badge.jsx';
import { fetchUserBadges } from '../lib/badges.js';
import { mediaUrl, onImageError } from '../lib/media.js';

const TABS = [['profil', 'Profil'], ['keamanan', 'Keamanan'], ['pesanan', 'Pesanan'], ['preferensi', 'Preferensi'], ['bahaya', 'Zona berbahaya']];
const STATUS_LABELS = { paid: 'Lunas', pending: 'Menunggu pembayaran', cancelled: 'Dibatalkan', refunded: 'Dikembalikan' };
const statusLabel = (status) => STATUS_LABELS[status] || status;

function AvatarUploader({ file, setFile, url, initial }) {
  const [preview, setPreview] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    if (!file) { setPreview(''); return undefined; }
    const objectUrl = URL.createObjectURL(file); setPreview(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [file]);
  return (
    <div className="avatar-editor">
      <div className="avatar-preview">
        {preview || url ? <img src={preview || url} alt="Pratinjau foto profil" /> : <span aria-hidden="true">{initial}</span>}
      </div>
      <div>
        <label htmlFor="avatar">Foto profil</label>
        <input id="avatar" type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => {
          const f = e.target.files?.[0];
          if (!f) return;
          if (!['image/jpeg', 'image/png', 'image/webp'].includes(f.type) || f.size > 2097152) { setError('Pilih JPG, PNG, atau WebP maksimal 2 MB.'); e.target.value = ''; return; }
          setError('');
          setFile(f);
        }} />
        <small>JPG, PNG, atau WebP · maks. 2 MB. Foto dipotong dari tengah.</small>
        {error && <p role="alert" className="error">{error}</p>}
      </div>
    </div>
  );
}

async function cropAvatar(file) {
  const image = await createImageBitmap(file);
  try {
    const size = Math.min(image.width, image.height);
    const canvas = document.createElement('canvas'); canvas.width = 512; canvas.height = 512;
    canvas.getContext('2d').drawImage(image, (image.width - size) / 2, (image.height - size) / 2, size, size, 0, 0, 512, 512);
    return await new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Foto tidak dapat diproses.'))), 'image/webp', 0.85));
  } finally {
    image.close();
  }
}

async function cropBanner(file) {
  const image = await createImageBitmap(file);
  try {
    const targetRatio = 3;
    const sourceRatio = image.width / image.height;
    let sx = 0; let sy = 0; let sw = image.width; let sh = image.height;
    if (sourceRatio > targetRatio) { sw = Math.round(image.height * targetRatio); sx = Math.round((image.width - sw) / 2); }
    else { sh = Math.round(image.width / targetRatio); sy = Math.round((image.height - sh) / 2); }
    const width = 1200; const height = 400;
    const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height;
    canvas.getContext('2d').drawImage(image, sx, sy, sw, sh, 0, 0, width, height);
    return await new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Banner tidak dapat diproses.'))), 'image/webp', 0.85));
  } finally {
    image.close();
  }
}

function ProfileForm({ profile, setProfile, user, badges = [] }) {
  const [form, setForm] = useState({ display_name: profile.display_name || '', username: profile.username || '', whatsapp: profile.whatsapp || '' });
  const [file, setFile] = useState(null);
  const [bannerFile, setBannerFile] = useState(null);
  const [bannerPreview, setBannerPreview] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  useEffect(() => {
    if (!bannerFile) { setBannerPreview(''); return undefined; }
    const objectUrl = URL.createObjectURL(bannerFile); setBannerPreview(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [bannerFile]);
  const changeBanner = (e) => {
    const f = e.target.files?.[0]; if (!f) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(f.type) || f.size > 2097152) { setMessage('Pilih JPG, PNG, atau WebP maksimal 2 MB untuk banner.'); e.target.value = ''; return; }
    setMessage(''); setBannerFile(f);
  };
  const changed = file || bannerFile || Object.keys(form).some((k) => form[k] !== (profile[k] || ''));
  const change = (e) => setForm({ ...form, [e.target.name]: e.target.value });

  async function save(e) {
    e.preventDefault(); setMessage('');
    if (!/^[a-z0-9_]{3,20}$/.test(form.username)) return setMessage('Username harus 3–20 huruf kecil, angka, atau underscore.');
    if (form.display_name.trim().length > 80) return setMessage('Nama maksimal 80 karakter.');
    if (form.whatsapp && !/^(\+62|62|0)8[0-9]{8,11}$/.test(form.whatsapp)) return setMessage('Nomor WhatsApp tidak valid. Gunakan contoh 081234567890.');
    setBusy(true); let path = null; let bannerPath = null;
    const prefix = `${import.meta.env.VITE_SUPABASE_URL}/storage/v1/object/public/avatars/${user.id}/`;
    try {
      let avatar_url = profile.avatar_url;
      if (file) {
        const blob = await cropAvatar(file); path = `${user.id}/${crypto.randomUUID()}.webp`;
        const { error } = await supabase.storage.from('avatars').upload(path, blob, { contentType: 'image/webp' }); if (error) throw error;
        avatar_url = supabase.storage.from('avatars').getPublicUrl(path).data.publicUrl;
      }
      let banner_url = profile.banner_url || null;
      if (bannerFile) {
        const blob = await cropBanner(bannerFile); bannerPath = `${user.id}/${crypto.randomUUID()}.webp`;
        const { error } = await supabase.storage.from('avatars').upload(bannerPath, blob, { contentType: 'image/webp' }); if (error) throw error;
        banner_url = supabase.storage.from('avatars').getPublicUrl(bannerPath).data.publicUrl;
      }
      const { data, error } = await supabase.from('profiles').update({ ...form, display_name: form.display_name.trim(), whatsapp: form.whatsapp || null, avatar_url, banner_url }).eq('id', user.id).select().single();
      if (error) throw error;
      if (path && profile.avatar_url && profile.avatar_url.startsWith(prefix)) {
        const old = `${user.id}/${profile.avatar_url.slice(prefix.length)}`;
        const { error: removeError } = await supabase.storage.from('avatars').remove([old]);
        if (removeError) setMessage('Profil tersimpan, tetapi foto lama belum berhasil dihapus.');
      }
      if (bannerPath && profile.banner_url && profile.banner_url.startsWith(prefix)) {
        const oldBanner = `${user.id}/${profile.banner_url.slice(prefix.length)}`;
        const { error: removeError } = await supabase.storage.from('avatars').remove([oldBanner]);
        if (removeError) setMessage('Profil tersimpan, tetapi banner lama belum berhasil dihapus.');
      }
      setProfile(data); setFile(null); setBannerFile(null); setMessage((m) => m || 'Profil berhasil disimpan.');
      window.dispatchEvent(new Event('caesar:profile-updated'));
    } catch (error) {
      if (path) await supabase.storage.from('avatars').remove([path]);
      if (bannerPath) await supabase.storage.from('avatars').remove([bannerPath]);
      setMessage(error.code === '23505' ? 'Username sudah dipakai.' : `Profil belum tersimpan: ${error.message}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="account-form" onSubmit={save}>
      <h2>Profil</h2>
      <p className="muted">Perbarui informasi yang ingin kamu tampilkan.</p>
      <div className="banner-editor">
        <div className="banner-preview">{(bannerPreview || profile.banner_url) ? <img src={bannerPreview || profile.banner_url} alt="Pratinjau banner profil" onError={onImageError('')} /> : <span>Belum ada banner</span>}</div>
        <div>
          <label htmlFor="banner">Banner profil</label>
          <input id="banner" type="file" accept="image/jpeg,image/png,image/webp" onChange={changeBanner} />
          <small>JPG, PNG, atau WebP · maks. 2 MB. Rasio lebar 3:1.</small>
        </div>
      </div>
      {badges.length > 0 && <div className="identity-badges"><span className="meta">Badge akun</span><BadgeList badges={badges} /></div>}
      <AvatarUploader file={file} setFile={setFile} url={profile.avatar_url} initial={(profile.display_name || profile.username || '?').slice(0, 1).toUpperCase()} />
      <label>Nama tampilan<input className="field" name="display_name" value={form.display_name} onChange={change} maxLength={80} /></label>
      <label>Username<input className="field" name="username" value={form.username} onChange={change} maxLength={20} autoCapitalize="none" /></label>
      <label>Nomor WhatsApp (opsional)<input className="field" name="whatsapp" type="tel" value={form.whatsapp} onChange={change} placeholder="081234567890" /></label>
      <button className="btn-solid" disabled={!changed || busy}>{busy ? 'Menyimpan…' : 'Simpan perubahan'}</button>
      {message && <p role="status" className="account-message">{message}</p>}
    </form>
  );
}

function SecurityForm({ user }) {
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [current, setCurrent] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');

  async function changePassword(e) {
    e.preventDefault(); setMsg('');
    if (!current) return setMsg('Masukkan password saat ini.');
    if (password.length < MIN_PASSWORD) return setMsg(`Password baru minimal ${MIN_PASSWORD} karakter.`);
    if (password !== confirm) return setMsg('Konfirmasi password tidak sama.');
    setBusy(true);
    try {
      const { error: authError } = await supabase.auth.signInWithPassword({ email: user.email, password: current });
      if (authError) { setMsg('Verifikasi gagal. Periksa password saat ini atau coba lagi nanti.'); return; }
      const { error } = await supabase.auth.updateUser({ password });
      if (error) { setMsg(`Password belum berhasil diubah: ${error.message}`); return; }
      setCurrent(''); setPassword(''); setConfirm(''); setMsg('Password berhasil diubah.');
    } catch {
      setMsg('Tidak dapat terhubung. Coba lagi nanti.');
    } finally {
      setBusy(false);
    }
  }

  const signOutEverywhere = async () => {
    setBusy(true);
    const { error } = await supabase.auth.signOut({ scope: 'global' });
    if (error) setMsg(error.message);
    setBusy(false);
  };

  return (
    <div className="account-form">
      <h2>Keamanan</h2>
      <p>Email saat ini: <strong>{user.email}</strong></p>
      <form className="account-form" onSubmit={changePassword}>
        <label>Password saat ini<input className="field" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} required /></label>
        <label>Password baru (minimal {MIN_PASSWORD} karakter)<input className="field" type="password" autoComplete="new-password" minLength={MIN_PASSWORD} value={password} onChange={(e) => setPassword(e.target.value)} required /></label>
        <label>Ulangi password baru<input className="field" type="password" autoComplete="new-password" minLength={MIN_PASSWORD} value={confirm} onChange={(e) => setConfirm(e.target.value)} required /></label>
        <button className="btn-solid" disabled={busy}>{busy ? 'Memproses…' : 'Ubah password'}</button>
      </form>
      <button type="button" className="btn-ghost" disabled={busy} onClick={signOutEverywhere}>Keluar dari semua perangkat</button>
      {msg && <p role="status" className="account-message">{msg}</p>}
    </div>
  );
}

function OrderHistory({ user }) {
  const [orders, setOrders] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    supabase.from('orders').select('id,created_at,total,status,order_items(quantity,products(name))').eq('user_id', user.id).order('created_at', { ascending: false })
      .then(({ data, error: err }) => { if (live) { setError(err?.message || ''); setOrders(data || []); } });
    return () => { live = false; };
  }, [user.id]);

  return (
    <div className="account-form">
      <h2>Pesanan</h2>
      {error ? <p role="alert" className="error">Riwayat tidak dapat dimuat: {error}</p>
        : !orders ? <p role="status" className="muted">Memuat pesanan…</p>
        : !orders.length ? <p>Belum ada pesanan. <Link to="/katalog" className="text-link">Lihat katalog</Link>.</p>
        : orders.map((o) => (
          <div className="order-card" key={o.id}>
            <strong>{o.order_items?.map((i) => `${i.products?.name || 'Produk'} × ${i.quantity}`).join(', ') || 'Pesanan'}</strong>
            <p>{new Date(o.created_at).toLocaleDateString('id-ID')} · {rupiah(o.total)} · {statusLabel(o.status)}</p>
            {o.status === 'paid' && <a href={waLink(`Halo, saya ingin bantuan akses ulang pesanan ${o.id}.`)} rel="noopener noreferrer">Minta akses ulang lewat WhatsApp</a>}
            {o.status === 'pending' && <p>Pembayaran belum tersedia untuk dilanjutkan di halaman ini. Hubungi kami lewat WhatsApp.</p>}
          </div>
        ))}
    </div>
  );
}

function PreferencesForm({ profile, setProfile, user }) {
  const { theme, toggle } = useTheme();
  const [marketing, setMarketing] = useState(!!profile.marketing_opt_in);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  async function save() {
    setBusy(true);
    const { data, error } = await supabase.from('profiles').update({ theme, marketing_opt_in: marketing }).eq('id', user.id).select().single();
    setBusy(false);
    if (error) setMsg(`Gagal menyimpan: ${error.message}`);
    else { setProfile(data); setMsg('Preferensi tersimpan.'); }
  }

  return (
    <div className="account-form">
      <h2>Preferensi</h2>
      <p>Tema saat ini: {theme === 'dark' ? 'Gelap' : 'Terang'}</p>
      <button type="button" className="btn-ghost" onClick={() => toggle()}>Ganti tema</button>
      <label className="check"><input type="checkbox" checked={marketing} onChange={(e) => setMarketing(e.target.checked)} /> <span>Terima email pembaruan produk</span></label>
      <button className="btn-solid" disabled={busy || (marketing === !!profile.marketing_opt_in && theme === profile.theme)} onClick={save}>{busy ? 'Menyimpan…' : 'Simpan preferensi'}</button>
      {msg && <p role="status" className="account-message">{msg}</p>}
    </div>
  );
}

function DangerZone() {
  return (
    <div className="account-form">
      <h2>Zona berbahaya</h2>
      <p>Penghapusan akun mandiri belum tersedia. Untuk meminta bantuan, hubungi kami lewat WhatsApp.</p>
      <p>Data pesanan mungkin perlu disimpan secara anonim untuk pembukuan. Jangan kirim password melalui WhatsApp.</p>
      <a className="btn-ghost" href={waLink('Halo, saya ingin bantuan terkait penghapusan akun.')} rel="noopener noreferrer">Hubungi kami</a>
    </div>
  );
}

export default function AccountPage() {
  const { user, ready } = useAuth();
  const location = useLocation();
  const [params] = useSearchParams();
  const tab = TABS.some(([key]) => key === params.get('tab')) ? params.get('tab') : 'profil';
  const [profile, setProfile] = useState(null);
  const [badges, setBadges] = useState([]);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!user) return undefined;
    let live = true; setProfile(null); setBadges([]);
    supabase.from('profiles').select('id,display_name,username,whatsapp,avatar_url,banner_url,marketing_opt_in,theme').eq('id', user.id).maybeSingle()
      .then(({ data, error: err }) => { if (live) { setProfile(data); setError(err?.message || (!data ? 'Profil tidak ditemukan.' : '')); } });
    fetchUserBadges(supabase, user.id).then((rows) => { if (live) setBadges(rows); });
    return () => { live = false; };
  }, [user?.id]);

  if (!ready) return <section className="section container"><p className="muted" role="status">Memuat…</p></section>;
  if (!user) return <Navigate to="/login" state={{ from: location.pathname + location.search }} replace />;

  const content = !profile
    ? <p role="status" className={error ? 'error' : 'muted'}>{error ? `Profil tidak dapat dimuat: ${error}` : 'Memuat profil…'}</p>
    : tab === 'profil' ? <ProfileForm profile={profile} setProfile={setProfile} user={user} badges={badges} />
    : tab === 'keamanan' ? <SecurityForm user={user} />
    : tab === 'pesanan' ? <OrderHistory user={user} />
    : tab === 'preferensi' ? <PreferencesForm profile={profile} setProfile={setProfile} user={user} />
    : <DangerZone />;

  const cover = profile?.banner_url ? mediaUrl(profile.banner_url, '') : (badges.length > 0 ? '/developer-banner.jpg' : '');
  const initial = (profile?.display_name || profile?.username || user.email || '?').slice(0, 1).toUpperCase();

  return (
    <section className="section container account-layout">
      <div>
        <div className="profile-banner">
          {cover ? <img src={cover} alt="Banner profil kamu" onError={onImageError('')} /> : <div className="profile-banner-empty">Banner profil belum diatur. Unggah di tab Profil.</div>}
        </div>
        <div className="identity-row">
          <div className="avatar-preview identity-photo">{profile?.avatar_url ? <img src={profile.avatar_url} alt="" onError={onImageError('')} /> : <span aria-hidden="true">{initial}</span>}</div>
          <div className="identity-meta">
            <strong>{profile?.display_name || profile?.username || 'kamu'}</strong>
            {badges.length > 0 ? <BadgeList badges={badges} /> : <p className="meta">Akun Caêsâr</p>}
          </div>
        </div>
        <h1 className="display account-title">Halo,<br />{profile?.display_name || profile?.username || 'kamu'}.</h1>
        <p className="muted">Semua yang kamu butuhkan untuk mengelola akunmu, di satu tempat.</p>
      </div>
      <div>
        <nav aria-label="Menu akun" className="account-tabs">
          {TABS.map(([key, label]) => (
            <Link key={key} to={`/akun?tab=${key}`} aria-current={tab === key ? 'page' : undefined}>{label}</Link>
          ))}
        </nav>
        <Panel className="account-panel">{content}</Panel>
      </div>
    </section>
  );
}
