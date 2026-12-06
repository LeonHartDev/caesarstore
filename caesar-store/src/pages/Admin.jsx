import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import AdminSeCoin from '../components/AdminSeCoin.jsx';
import Panel from '../components/Panel.jsx';
import { SECOIN_ENABLED } from '../config/secoin.js';
import { supabase } from '../lib/supabase.js';
import { useAuth } from '../context/AuthContext.jsx';
import { rupiah, AI_MODELS } from '../config/contact.js';
import { useDialog } from '../lib/useDialog.js';

const CATEGORIES = ['copywriting', 'desain', 'coding', 'riset', 'produktivitas'];
const EMPTY = { name: '', slug: '', category: 'copywriting', price: '', secoin_price: '', description: '', preview_text: '', rating: '0', image_url: '', ai_models: [] };

function validate(f) {
  const e = {};
  if (f.name.trim().length < 3 || f.name.length > 120) e.name = 'Nama 3 sampai 120 karakter.';
  if (!/^[a-z0-9-]{3,80}$/.test(f.slug)) e.slug = 'Slug: huruf kecil, angka, tanda hubung (3–80).';
  if (!CATEGORIES.includes(f.category)) e.category = 'Kategori tidak valid.';
  if (!/^\d+$/.test(String(f.price))) e.price = 'Harga harus bilangan bulat, tidak negatif.';
  if (f.secoin_price && (!/^\d+$/.test(String(f.secoin_price)) || (Number(f.secoin_price) < 1 || Number(f.secoin_price) > 100000))) e.secoin_price = 'Harga SeCoin harus bilangan bulat positif.';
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

function SeCoinPriceDialog({ product, onCancel, onSave, busy, error }) {
  const ref = useRef(null);
  const priceRef = useRef(null);
  const [price, setPrice] = useState(product.secoin_price == null ? '' : String(product.secoin_price));
  const [reason, setReason] = useState('');
  useDialog(ref, onCancel, priceRef);
  return (
    <div className="modal-backdrop">
      <Panel ref={ref} className="modal" role="dialog" aria-modal="true" aria-labelledby="secoin-price-title">
        <h2 id="secoin-price-title" className="display text-[28px]">Harga SeCoin</h2>
        <p className="text-sm muted">{product.name}. Isi 1 sampai 100000, atau kosongkan untuk menonaktifkan SeCoin di produk ini.</p>
        <label htmlFor="secoin-price" className="field-label">
          Harga SeCoin
          <input ref={priceRef} id="secoin-price" className="field" type="number" min="1" max="100000" step="1" value={price} onChange={(e) => setPrice(e.target.value)} />
        </label>
        <label htmlFor="secoin-reason" className="field-label">
          Alasan perubahan (minimal 5 karakter)
          <input id="secoin-reason" className="field" maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
        </label>
        {error && <p role="alert" className="error">{error}</p>}
        <div className="modal-actions">
          <button type="button" className="btn-ghost" onClick={onCancel}>Batal</button>
          <button type="button" className="btn-solid" disabled={busy} onClick={() => onSave(price.trim(), reason)}>{busy ? 'Menyimpan…' : 'Simpan harga'}</button>
        </div>
      </Panel>
    </div>
  );
}

function DeleteDialog({ name, onCancel, onConfirm }) {
  const ref = useRef(null);
  const cancelRef = useRef(null);
  useDialog(ref, onCancel, cancelRef);
  return (
    <div className="modal-backdrop">
      <Panel ref={ref} className="modal" role="dialog" aria-modal="true" aria-labelledby="del-title">
        <h2 id="del-title" className="display text-[28px]">Hapus produk?</h2>
        <p className="muted">{name} akan dihapus permanen.</p>
        <div className="modal-actions">
          <button ref={cancelRef} className="btn-ghost" type="button" onClick={onCancel}>Batal</button>
          <button className="btn-accent" type="button" onClick={onConfirm}>Hapus</button>
        </div>
      </Panel>
    </div>
  );
}

export default function Admin() {
  const { user, isAdmin, ready } = useAuth();
  const [products, setProducts] = useState(null);
  const [form, setForm] = useState(EMPTY);
  const [slugEdited, setSlugEdited] = useState(false); // slug ikut nama sampai pengguna mengeditnya sendiri
  const [errors, setErrors] = useState({});
  const [toast, setToast] = useState(null);
  const [confirmId, setConfirmId] = useState(null);
  const [secoinTarget, setSecoinTarget] = useState(null);
  const [secoinError, setSecoinError] = useState('');
  const [loadError, setLoadError] = useState('');
  const [busy, setBusy] = useState(false);
  const toastTimer = useRef(null);

  const notify = useCallback((msg) => {
    setToast(msg);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 2800);
  }, []);

  useEffect(() => () => clearTimeout(toastTimer.current), []);

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from('products')
      .select('id,slug,name,category,price,rating,image_url,release_number,ai_models' + (SECOIN_ENABLED ? ',secoin_price' : ''))
      .order('release_number', { ascending: false });
    if (error) {
      setLoadError('Gagal memuat produk: ' + error.message);
      setProducts([]);
    } else {
      setProducts(data || []);
      setLoadError('');
    }
  }, []);

  useEffect(() => { if (isAdmin) load(); }, [isAdmin, load]);

  const closeConfirm = useCallback(() => setConfirmId(null), []);
  const closeSeCoin = useCallback(() => { setSecoinTarget(null); setSecoinError(''); }, []);

  if (!ready) return <section className="section container"><p className="muted" role="status">Memuat…</p></section>;
  if (!user) return <Navigate to="/login" replace />;
  if (!isAdmin) {
    return (
      <section className="section container stack-lg">
        <h1 className="display page-title">Khusus admin</h1>
        <p className="error" role="alert">Akun ini tidak punya akses admin.</p>
        <Link to="/katalog" className="text-link">Kembali ke katalog</Link>
      </section>
    );
  }

  const update = (k) => (e) => {
    const v = e.target.value;
    if (k === 'slug') setSlugEdited(true);
    setForm((f) => ({ ...f, [k]: v, ...(k === 'name' && !slugEdited ? { slug: slugify(v) } : {}) }));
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
    setSlugEdited(false);
    setErrors({});
    notify('Produk ditambahkan.');
    load();
  };

  const onSetSeCoinPrice = async (priceInput, reason) => {
    const price = priceInput === '' ? null : Number(priceInput);
    if (priceInput !== '' && (!/^\d+$/.test(priceInput) || price < 1 || price > 100000)) {
      return setSecoinError('Harga SeCoin harus bilangan bulat antara 1 dan 100000.');
    }
    if (reason.trim().length < 5 || reason.length > 500) return setSecoinError('Tulis alasan perubahan minimal 5 karakter.');
    setBusy(true);
    const { error } = await supabase.rpc('secoin_admin_set_price', { p_product: secoinTarget.id, p_price: price, p_reason: reason });
    setBusy(false);
    if (error) {
      console.error(error);
      return setSecoinError('Harga SeCoin belum berubah. Coba lagi sebentar.');
    }
    closeSeCoin();
    notify('Harga SeCoin diperbarui.');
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

  const confirmTarget = products?.find((p) => p.id === confirmId);

  return (
    <section className="section container stack-lg">
      <div>
        <p className="meta">Panel admin · <Link to="/admin/akses" className="link-target underline">Kelola admin</Link> · <Link to="/admin/badge" className="link-target underline">Kelola badge</Link></p>
        <h1 className="display page-title">Produk</h1>
      </div>

      {loadError && <p className="error" role="alert">{loadError}</p>}

      <div>
        <p className="meta table-hint">Geser tabel ke samping untuk melihat semua kolom.</p>
        <div className="table-wrap">
          <table className="admin">
            <thead>
              <tr><th>Gambar</th><th>Nama</th><th>Kategori</th><th>Model AI</th><th>Harga</th><th>Rating</th><th>Aksi</th></tr>
            </thead>
            <tbody>
              {products?.map((p) => (
                <tr key={p.id}>
                  <td data-label="Gambar">{p.image_url ? <img src={p.image_url} alt="" width={48} height={36} style={{ objectFit: 'cover' }} /> : <span className="meta">Tidak ada</span>}</td>
                  <td data-label="Nama"><strong>{p.name}</strong></td>
                  <td data-label="Kategori">{p.category}</td>
                  <td data-label="Model AI">{(p.ai_models || []).join(', ') || 'Tidak ada'}</td>
                  <td data-label="Harga">{rupiah(p.price)}{SECOIN_ENABLED && <><br /><span>{p.secoin_price == null ? 'SeCoin nonaktif' : `${p.secoin_price} SC`}</span></>}</td>
                  <td data-label="Rating">{Number(p.rating).toFixed(1)}</td>
                  <td data-label="Aksi">
                    {SECOIN_ENABLED && <button type="button" className="btn-ghost btn-compact" onClick={() => { setSecoinTarget(p); setSecoinError(''); }}>Atur harga SeCoin</button>}
                    <button type="button" className="btn-ghost btn-compact" onClick={() => setConfirmId(p.id)}>Hapus</button>
                  </td>
                </tr>
              ))}
              {products === null && !loadError && (
                <tr><td colSpan={7} className="muted">Memuat produk…</td></tr>
              )}
              {products?.length === 0 && !loadError && (
                <tr><td colSpan={7} className="muted">Belum ada produk. Tambahkan lewat form di bawah.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <Panel as="form" className="admin-form" onSubmit={onCreate} noValidate>
        <p className="meta">Tambah produk</p>
        <label className="field-label">Nama<input className="field" value={form.name} onChange={update('name')} />{errors.name && <span className="error">{errors.name}</span>}</label>
        <label className="field-label">Slug<input className="field" value={form.slug} onChange={update('slug')} />{errors.slug && <span className="error">{errors.slug}</span>}</label>
        <label className="field-label">Kategori
          <select className="field" value={form.category} onChange={update('category')}>
            {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </label>
        <fieldset>
          <legend>Model AI (pilih satu atau lebih)</legend>
          <div className="flex flex-wrap gap-2">
            {AI_MODELS.map((m) => (
              <label key={m} className="tag">
                <input type="checkbox" checked={form.ai_models.includes(m)} onChange={() => toggleModel(m)} />
                {m}
              </label>
            ))}
          </div>
          {errors.ai_models && <span className="error">{errors.ai_models}</span>}
        </fieldset>
        <label className="field-label">Harga (Rp)<input className="field" type="number" min="0" step="1" value={form.price} onChange={update('price')} />{errors.price && <span className="error">{errors.price}</span>}</label>
        {SECOIN_ENABLED && <label className="field-label">Harga SeCoin (opsional)<input className="field" type="number" min="1" step="1" value={form.secoin_price} onChange={update('secoin_price')} />{errors.secoin_price && <span className="error">{errors.secoin_price}</span>}</label>}
        <label className="field-label">Deskripsi<textarea className="field" rows={3} value={form.description} onChange={update('description')} />{errors.description && <span className="error">{errors.description}</span>}</label>
        <label className="field-label">Teks preview (contoh prompt)<textarea className="field" rows={4} value={form.preview_text} onChange={update('preview_text')} />{errors.preview_text && <span className="error">{errors.preview_text}</span>}</label>
        <label className="field-label">Rating (0–5)<input className="field" value={form.rating} onChange={update('rating')} />{errors.rating && <span className="error">{errors.rating}</span>}</label>
        <label className="field-label">URL gambar (https)<input className="field" value={form.image_url} onChange={update('image_url')} />{errors.image_url && <span className="error">{errors.image_url}</span>}</label>
        <button className="btn-solid justify-self-start" type="submit">Simpan produk</button>
      </Panel>

      {SECOIN_ENABLED && <AdminSeCoin />}

      {confirmTarget && <DeleteDialog name={confirmTarget.name} onCancel={closeConfirm} onConfirm={() => onDelete(confirmTarget.id)} />}
      {secoinTarget && (
        <SeCoinPriceDialog
          product={secoinTarget}
          onCancel={closeSeCoin}
          onSave={onSetSeCoinPrice}
          busy={busy}
          error={secoinError}
        />
      )}

      {toast && <div className="toast" role="status">{toast}</div>}
    </section>
  );
}
