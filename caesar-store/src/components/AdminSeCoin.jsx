import { useCallback, useEffect, useRef, useState } from 'react';
import Panel from './Panel.jsx';
import { supabase } from '../lib/supabase.js';
import { useDialog } from '../lib/useDialog.js';

const STATUS_LABELS = { pending: 'Menunggu', confirmed: 'Terkonfirmasi', cancelled: 'Dibatalkan' };
const TYPE_LABELS = { top_up: 'Top-up', purchase: 'Pembelian', adjust: 'Penyesuaian', refund: 'Pengembalian' };

function ConfirmDialog({ id, reason, setReason, error, busy, onCancel, onConfirm }) {
  const ref = useRef(null);
  const cancelRef = useRef(null);
  useDialog(ref, onCancel, cancelRef);
  return (
    <div className="modal-backdrop">
      <Panel ref={ref} className="modal" role="dialog" aria-modal="true" aria-labelledby="secoin-confirm-title">
        <h2 id="secoin-confirm-title" className="display text-[28px]">Konfirmasi pembayaran?</h2>
        <p className="text-sm muted">Pastikan pembayaran sudah diverifikasi secara terpisah. Transaksi {id} akan ditandai terkonfirmasi.</p>
        <label htmlFor="secoin-why" className="field-label">
          Detail verifikasi (minimal 5 karakter)
          <textarea id="secoin-why" className="field" rows={3} minLength={5} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
        </label>
        {error && <p role="alert" className="error">{error}</p>}
        <div className="modal-actions">
          <button ref={cancelRef} type="button" className="btn-ghost" onClick={onCancel}>Batal</button>
          <button type="button" className="btn-solid" disabled={busy} onClick={onConfirm}>{busy ? 'Memproses…' : 'Konfirmasi'}</button>
        </div>
      </Panel>
    </div>
  );
}

export default function AdminSeCoin() {
  const [entries, setEntries] = useState(null);
  const [error, setError] = useState('');
  const [userId, setUserId] = useState('');
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmId, setConfirmId] = useState(null);
  const [why, setWhy] = useState('');
  const [dialogError, setDialogError] = useState('');
  // A failed load is not an empty list: the error message stands alone instead of "Belum ada transaksi."
  const [listFailed, setListFailed] = useState(false);

  const load = useCallback(async () => {
    const { data, error: err } = await supabase.rpc('secoin_admin_transactions');
    if (err) { console.error(err); setError('Transaksi SeCoin tidak dapat dimuat. Coba muat ulang halaman.'); setEntries([]); setListFailed(true); }
    else { setEntries(data || []); setError(''); setListFailed(false); }
  }, []);

  useEffect(() => { load(); }, [load]);

  const closeConfirm = useCallback(() => { setConfirmId(null); setWhy(''); setDialogError(''); }, []);

  async function confirm() {
    if (why.trim().length < 5) return setDialogError('Tulis detail verifikasi minimal 5 karakter.');
    setBusy(true);
    const { error: err } = await supabase.rpc('secoin_admin_confirm', { p_transaction: confirmId, p_reason: why });
    setBusy(false);
    if (err) { console.error(err); return setDialogError('Konfirmasi belum berhasil. Coba lagi sebentar.'); }
    closeConfirm();
    await load();
  }

  async function adjust(e) {
    e.preventDefault();
    setBusy(true);
    const { error: err } = await supabase.rpc('secoin_admin_adjust', {
      p_user: userId.trim(),
      p_amount: Number(amount),
      p_reason: reason,
      p_request: crypto.randomUUID(),
    });
    setBusy(false);
    if (err) { console.error(err); return setError('Penyesuaian belum diterapkan. Periksa User ID dan jumlahnya, lalu coba lagi.'); }
    setUserId(''); setAmount(''); setReason(''); setError('');
    await load();
  }

  return (
    <Panel className="account-panel">
      <div className="account-form">
        <h2>Administrasi SeCoin</h2>
        <p className="muted">Konfirmasi top-up hanya setelah pembayaran diverifikasi secara terpisah. Setiap penyesuaian tercatat di log audit.</p>
        {error && <p role="alert" className="error">{error}</p>}
        <form className="account-form" onSubmit={adjust}>
          <label className="field-label">User ID<input className="field" value={userId} onChange={(e) => setUserId(e.target.value)} required /></label>
          <label className="field-label">Penyesuaian (tambah atau kurang SeCoin)<input className="field" type="number" step="1" value={amount} onChange={(e) => setAmount(e.target.value)} required /></label>
          <label className="field-label">Alasan<input className="field" minLength={5} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} required /></label>
          <button className="btn-solid justify-self-start" disabled={busy}>Terapkan penyesuaian</button>
        </form>
        <h3>Transaksi</h3>
        {entries === null ? <p role="status" className="muted">Memuat transaksi…</p>
          : listFailed ? null
          : !entries.length ? <p className="muted">Belum ada transaksi.</p>
          : entries.map((t) => (
            <div className="order-card" key={t.id}>
              <strong>{TYPE_LABELS[t.type] || t.type} · {t.amount} SC · {STATUS_LABELS[t.status] || t.status}</strong>
              <p>Pengguna: <span className="break-all">{t.user_id}</span></p>
              <p>{new Date(t.created_at).toLocaleString('id-ID')}</p>
              <p className="break-all">Referensi: {t.id}</p>
              {t.type === 'top_up' && t.status === 'pending' && (
                <button type="button" disabled={busy} className="btn-ghost btn-compact" onClick={() => { setConfirmId(t.id); setWhy(''); setDialogError(''); }}>
                  Konfirmasi pembayaran
                </button>
              )}
            </div>
          ))}
      </div>
      {confirmId && (
        <ConfirmDialog
          id={confirmId}
          reason={why}
          setReason={setWhy}
          error={dialogError}
          busy={busy}
          onCancel={closeConfirm}
          onConfirm={confirm}
        />
      )}
    </Panel>
  );
}
