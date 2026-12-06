import { Link } from 'react-router-dom';

export default function NotFound() {
  return (
    <section className="section container">
      <h1 className="display title-404">404</h1>
      <p>Halaman ini tidak ada di katalog.</p>
      <p><Link to="/" className="btn-ghost">Kembali ke beranda</Link></p>
    </section>
  );
}
