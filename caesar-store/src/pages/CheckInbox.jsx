import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';

const COOLDOWN = 60;

export default function CheckInbox() {
  const { state } = useLocation();
  const { resendSignup } = useAuth();
  const email = state?.email || '';
  const [left, setLeft] = useState(COOLDOWN); // cooldown awal setelah pendaftaran
  const [msg, setMsg] = useState('');

  useEffect(() => {
    if (left <= 0) return undefined;
    const t = setTimeout(() => setLeft((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [left]);

  const resend = async () => {
    if (!email || left > 0) return;
    setLeft(COOLDOWN);
    await resendSignup(email);
    setMsg('Jika email ini bisa dipakai, kami sudah mengirim ulang tautan konfirmasi.');
  };

  return (
    <section className="mx-auto grid max-w-md place-items-center px-4 py-16">
      <div className="grid w-full gap-5 rounded-2xl border border-[var(--line)] bg-[var(--card)] p-7">
        <p className="text-xs uppercase tracking-[0.14em] text-[var(--muted)]">Konfirmasi email</p>
        <h1 className="display text-[44px]">Cek inbox kamu</h1>
        <p className="text-base">
          Kami mengirim tautan konfirmasi ke <strong className="break-all">{email || 'email kamu'}</strong>.
          Akun belum aktif sampai tautan itu diklik.
        </p>
        <p className="text-sm text-[var(--muted)]">Tidak ada email? Cek folder spam atau promosi.</p>

        <button type="button" onClick={resend} disabled={!email || left > 0}
          className="min-h-11 rounded-full border border-[var(--fg)] px-5 font-bold disabled:opacity-50">
          {left > 0 ? `Kirim ulang dalam ${left} dtk` : 'Kirim ulang email'}
        </button>
        {msg && <p role="status" className="text-sm text-[var(--muted)]">{msg}</p>}

        <p className="text-sm text-[var(--muted)]">
          Sudah klik tautannya? <Link to="/login" className="font-bold text-[var(--fg)] underline">Masuk</Link>
        </p>
      </div>
    </section>
  );
}
