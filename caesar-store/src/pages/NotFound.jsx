import { Link } from 'react-router-dom';

export default function NotFound() {
  return (
    <section className="section container" style={{ textAlign: 'left' }}>
      <p className="meta accent">Halaman 404</p>
      <h1 className="display" style={{ fontSize: 'clamp(72px, 16vw, 220px)' }}>404</h1>
      <p style={{ fontWeight: 700 }}>Halaman ini tidak ada di katalog.</p>
      <p><Link to="/" className="btn-ghost">Kembali ke beranda</Link></p>
    </section>
  );
}
