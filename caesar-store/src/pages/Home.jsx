import { Link } from 'react-router-dom';
import GlassPanel from '../components/GlassPanel.jsx';
import { useAuth } from '../context/AuthContext.jsx';

const PHOTO = 'https://files.catbox.moe/w0rdfp.jpg';
const MODELS = ['ChatGPT', 'Claude', 'Gemini', 'DeepSeek', 'Qwen'];

export default function Home() {
  const { user } = useAuth();

  return (
    <section className="section container home-page">
      <GlassPanel as="article" className="home-hero">
        <div className="home-copy">
          <p className="home-eyebrow"><span aria-hidden="true" /> DIGITAL PROMPT STORE</p>
          <h1 className="display">Ide lebih cepat.<br /><span>Hasil lebih baik.</span></h1>
          <p className="home-description">Temukan prompt AI siap pakai untuk membantu pekerjaan dan ide kreatifmu.</p>
          <div className="home-actions">
            <Link to="/katalog" className="btn-solid">Jelajahi katalog <span aria-hidden="true">↗</span></Link>
            <Link to={user ? '/account' : '/daftar'} className="btn-ghost">{user ? 'Akun saya' : 'Buat akun'}</Link>
          </div>
          <div className="home-models"><span>Untuk model favoritmu</span><div>{MODELS.map(model => <span className="home-model" key={model}>{model}</span>)}<span className="home-model">+ lainnya</span></div></div>
        </div>
        <div className="home-image"><img src={PHOTO} alt="" fetchPriority="high" /><span className="home-image-label">CAÊSÂR <span> / DIGITAL COLLECTION</span></span></div>
      </GlassPanel>
      <div className="home-intro"><div><p className="meta">DIBUAT UNTUK MEMUDAHKAN</p><h2>Mulai dari ide yang tepat.</h2></div><p>Jelajahi koleksi prompt dengan contoh penggunaan, lalu pilih yang sesuai kebutuhanmu.</p><Link to="/katalog" className="home-text-link">Lihat semua produk <span aria-hidden="true">↗</span></Link></div>
    </section>
  );
}
