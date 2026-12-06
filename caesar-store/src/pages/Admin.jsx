import AdminSeCoin from '../components/AdminSeCoin.jsx';
import { SECOIN_ENABLED } from '../config/secoin.js';
import { useEffect, useState, useCallback } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { supabase } from '../lib/supabase.js';
import { useAuth } from '../context/AuthContext.jsx';
import GlassPanel from '../components/GlassPanel.jsx';
import { rupiah, AI_MODELS } from '../config/contact.js';

const CATEGORIES = ['copywriting', 'desain', 'coding', 'riset', 'produktivitas'];
const EMPTY = { name: '', slug: '', category: 'copywriting', price: '', secoin_price: '', description: '', preview_text: '', rating: '0', image_url: '', ai_models: [] };

function validate(f) {
  const e = {};
  if (f.name.trim().length < 3 || f.name.length > 120) e.name = 'Nama 3 sampai 120 karakter.';
  if (!/^[a-z0-9-]{3,80}$/.test(f.slug)) e.slug = 'Slug: huruf kecil, angka, tanda hubung (3–80).';
  if (!CATEGORIES.includes(f.category)) e.category = 'Kategori tidak valid.';
  if (!/^\d+$/.test(String(f.price))) e.price = 'Harga harus bilangan bulat, tidak negatif.';
  if (f.secoin_price && (!/^\d+$/.test(String(f.secoin_price)) || (Number(f.secoin_price) < 1 || Number(f.secoin_price) > 100000))) e.secoin_price = 'SeCoin price must be a positive integer.';
  if (f.description.length > 2000) e.description = 'Maksimal 2000 karakter.';
  if (f.preview_text.length > 4000) e.preview_text = 'Maksimal 4000 karakter.';
  const r = Number(f.rating);
  if (Number.isNaN(r) || r < 0 || r > 5) e.rating = 'Rating 0 sampai 5.';
  if (f.image_url && !/^https:\/\/.+/.test(f.image_url)) e.image_url = 'URL gambar harus https.';
  if (!f.ai_models.length) e.ai_models = 'Pilih minimal satu model AI.';
  if (f.ai_models.some((m) => !AI_MODELS.includes(m))) e.ai_models = 'Model AI tidak valid.';
  return e;
}

const slugify = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80);

export default function Admin() {
  const { user, isAdmin, ready } = useAuth();
  const [products, setProducts] = useState([]);
  const [form, setForm] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [toast, setToast] = useState(null);
  const [confirmId, setConfirmId] = useState(null);
  const [loadError, setLoadError] = useState('');

  const notify = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2800);
  };

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from('products')
      .select('id,slug,name,category,price,rating,image_url,release_number,ai_models' + (SECOIN_ENABLED ? ',secoin_price' : ''))
      .order('release_number', { ascending: false });
    if (error) setLoadError('Gagal memuat produk: ' + error.message);
    else setProducts(data || []);
  }, []);

  useEffect(() => { if (isAdmin) load(); }, [isAdmin, load]);

  // Escape menutup dialog hapus
  useEffect(() => {
    if (!confirmId) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') setConfirmId(null); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [confirmId]);

  if (ready && !user) return <Navigate to="/login" replace />;
  if (ready && !isAdmin) {
    return <section className="section container"><p className="error">Akun ini tidak punya akses admin.</p></section>;
  }

  const update = (k) => (e) => {
    const v = e.target.value;
    setForm((f) => ({ ...f, [k]: v, ...(k === 'name' && !f.slug ? { slug: slugify(v) } : {}) }));
  };

  const toggleModel = (m) => setForm((f) => ({
    ...f,
    ai_models: f.ai_models.includes(m) ? f.ai_models.filter((x) => x !== m) : [...f.ai_models, m],
  }));

  const logActivity = (action, entityId, detail) =>
    supabase.from('admin_activity_log').insert({ actor_id: user.id, action, entity: 'product', entity_id: String(entityId), detail });

  const onCreate = async (e) => {
    e.preventDefault();
    const errs = validate(form);
    setErrors(errs);
    if (Object.keys(errs).length) return;
    const { data, error } = await supabase
      .from('products')
      .insert({
        name: form.name.trim(),
        slug: form.slug,
        category: form.category,
        price: Number(form.price),
        ...(SECOIN_ENABLED ? { secoin_price: form.secoin_price ? Number(form.secoin_price) : null } : {}),
        description: form.description || null,
        preview_text: form.preview_text || null,
        rating: Number(form.rating),
        image_url: form.image_url || null,
        ai_models: form.ai_models,
      })
      .select('id,slug,name,category,price,rating,image_url,release_number,ai_models')
      .single();
    if (error) return notify('Gagal menambah produk: ' + error.message);
    await logActivity('product.create', data.id, { name: data.name });
    setForm(EMPTY);
    setErrors({});
    notify('Produk ditambahkan.');
    load();
  };

  const onSetSeCoinPrice = async (product) => {
    const input = window.prompt('SeCoin price (1–100000), or leave empty to disable:', product.secoin_price ?? '');
    if (input === null) return;
    const trimmed = input.trim();
    const price = trimmed === '' ? null : Number(trimmed);
    if (trimmed !== '' && (!/^\d+$/.test(trimmed) || !Number.isInteger(price) || price < 1 || price > 100000)) return notify('Invalid SeCoin price.');
    const reason = window.prompt('Reason for changing this price (at least 5 characters):');
    if (!reason || reason.trim().length < 5 || reason.length > 500) return notify('A reason is required.');
    const { error } = await supabase.rpc('secoin_admin_set_price', { p_product: product.id, p_price: price, p_reason: reason });
    if (error) return notify('Could not update SeCoin price: ' + error.message);
    notify('SeCoin price updated.');
    await load();
  };

  const onDelete = async (id) => {
    const target = products.find((p) => p.id === id);
    const { error } = await supabase.from('products').delete().eq('id', id);
    setConfirmId(null);
    if (error) return notify('Gagal menghapus: ' + error.message);
    await logActivity('product.delete', id, { name: target?.name });
    notify('Produk dihapus.');
    load();
  };

  return (
    <section className="section container" style={{ display: 'grid', gap: 40 }}>
      <div>
        <p className="meta">Panel admin · <Link to="/admin/akses" className="underline">Kelola admin</Link> · <Link to="/admin/badge" className="underline">Kelola badge</Link></p>
        <h1 className="display" style={{ fontSize: 'clamp(40px, 6vw, 80px)' }}>Produk</h1>
      </div>

      {loadError && <p className="error">{loadError}</p>}

      <div>
        <p className="meta table-hint" style={{ margin: '0 0 8px' }}>Geser tabel ke samping untuk melihat semua kolom.</p>
        <div style={{ overflowX: 'auto' }}>
        <table className="admin">
          <thead>
            <tr><th>Gambar</th><th>Nama</th><th>Kategori</th><th>Model AI</th><th>Harga</th><th>Rating</th><th>Aksi</th></tr>
          </thead>
          <tbody>
            {products.map((p) => (
              <tr key={p.id}>
                <td data-label="Gambar">{p.image_url ? <img src={p.image_url} alt="" width={48} height={36} style={{ objectFit: 'cover' }} /> : <span className="meta">—</span>}</td>
                <td data-label="Nama"><strong>{p.name}</strong></td>
                <td data-label="Kategori">{p.category}</td>
                <td data-label="Model AI">{(p.ai_models || []).join(', ') || '—'}</td>
                <td data-label="Harga">{rupiah(p.price)}{SECOIN_ENABLED && <><br /><span>{p.secoin_price == null ? "SeCoin disabled" : `${p.secoin_price} SC`}</span></>}</td>
                <td data-label="Rating">{Number(p.rating).toFixed(1)}</td>
                <td data-label="Aksi">{SECOIN_ENABLED && <button type="button" className="btn-ghost" onClick={() => onSetSeCoinPrice(p)}>Set SeCoin price</button>}<button type="button" className="btn-ghost" style={{ padding: '6px 12px' }} onClick={() => setConfirmId(p.id)}>Hapus</button></td>
              </tr>
            ))}
            {products.length === 0 && !loadError && (
              <tr><td colSpan={7} className="muted">Belum ada produk. Tambahkan lewat form di bawah.</td></tr>
            )}
          </tbody>
        </table>
        </div>
      </div>

      <GlassPanel as="form" onSubmit={onCreate} style={{ padding: 24, display: 'grid', gap: 16, maxWidth: 720 }} noValidate>
        <p className="meta" style={{ margin: 0 }}>Tambah produk</p>
        <label className="field-label">Nama<input className="field" value={form.name} onChange={update('name')} />{errors.name && <span className="error">{errors.name}</span>}</label>
        <label className="field-label">Slug<input className="field" value={form.slug} onChange={update('slug')} />{errors.slug && <span className="error">{errors.slug}</span>}</label>
        <label className="field-label">Kategori
          <select className="field" value={form.category} onChange={update('category')}>
            {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </label>
        <fieldset className="field-label" style={{ border: 0, padding: 0, margin: 0 }}>
          <legend style={{ marginBottom: 6 }}>Model AI (pilih satu atau lebih)</legend>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {AI_MODELS.map((m) => (
              <label key={m} className="tag" style={{ cursor: 'pointer', display: 'inline-flex', gap: 6, alignItems: 'center', minHeight: 44, padding: '8px 14px' }}>
                <input type="checkbox" checked={form.ai_models.includes(m)} onChange={() => toggleModel(m)} />
                {m}
              </label>
            ))}
          </div>
          {errors.ai_models && <span className="error">{errors.ai_models}</span>}
        </fieldset>
        <label className="field-label">Harga (Rp)<input className="field" inputMode="numeric" value={form.price} onChange={update('price')} />{errors.price && <span className="error">{errors.price}</span>}</label>
        {SECOIN_ENABLED && <label className="field-label">SeCoin price (optional)<input className="field" type="number" min="1" step="1" value={form.secoin_price} onChange={update('secoin_price')} />{errors.secoin_price && <span className="error">{errors.secoin_price}</span>}</label>}
        <label className="field-label">Deskripsi<textarea className="field" rows={3} value={form.description} onChange={update('description')} />{errors.description && <span className="error">{errors.description}</span>}</label>
        <label className="field-label">Teks preview (contoh prompt)<textarea className="field" rows={4} value={form.preview_text} onChange={update('preview_text')} />{errors.preview_text && <span className="error">{errors.preview_text}</span>}</label>
        <label className="field-label">Rating (0–5)<input className="field" value={form.rating} onChange={update('rating')} />{errors.rating && <span className="error">{errors.rating}</span>}</label>
        <label className="field-label">URL gambar (https)<input className="field" value={form.image_url} onChange={update('image_url')} />{errors.image_url && <span className="error">{errors.image_url}</span>}</label>
        <button className="btn-solid" type="submit">Simpan produk</button>
      </GlassPanel>

      {SECOIN_ENABLED && <AdminSeCoin />}
      <AnimatePresence>
        {confirmId && (
          <motion.div className="modal-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setConfirmId(null)}>
            <GlassPanel as="div" className="modal" role="dialog" aria-modal="true" aria-labelledby="del-title" onClick={(e) => e.stopPropagation()}
            >
              <h2 id="del-title" className="display" style={{ fontSize: 28 }}>Hapus produk?</h2>
              <p className="muted">Tindakan ini tidak bisa dibatalkan.</p>
              <div style={{ display: 'flex', gap: 12, justifyContent: 'flex-end' }}>
                <button className="btn-ghost" type="button" onClick={() => setConfirmId(null)}>Batal</button>
                <button className="btn-solid" type="button" onClick={() => onDelete(confirmId)}>Hapus</button>
              </div>
            </GlassPanel>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {toast && (
          <motion.div className="glass toast" role="status" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 16 }}>
            {toast}
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}
