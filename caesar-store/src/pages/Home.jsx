import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import Sparkle from '../components/Sparkle.jsx';

// Foto pertama yang dipakai di beranda
const PHOTO = 'https://files.catbox.moe/w0rdfp.jpg';
const CATEGORIES = ['ChatGPT', 'Claude', 'Gemini', 'DeepSeek', 'Qwen', 'z.ai', 'Llama', 'Muse', 'Nemotron'];

export default function Home() {
  const row = [...CATEGORIES, ...CATEGORIES];

  return (
    <>
      <section className="section container" style={{ paddingBottom: 0 }}>
        <motion.article
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ type: 'spring', stiffness: 120, damping: 18 }}
          style={{
            display: 'grid',
            gridTemplateColumns: 'minmax(0, 1fr)',
            maxWidth: 960,
            margin: '0 auto',
            background: 'var(--card)',
            border: '1px solid var(--line)',
            borderRadius: 6,
            boxShadow: '0 10px 24px rgba(0,0,0,0.12)',
            overflow: 'hidden',
          }}
          className="home-card"
        >
          <div style={{ position: 'relative', aspectRatio: '16 / 7', overflow: 'hidden', borderBottom: '1px solid var(--line)' }}>
            <img
              src={PHOTO}
              alt="Foto Caêsâr"
              fetchPriority="high"
              style={{ width: '100%', height: '100%', objectFit: 'cover', filter: 'grayscale(1) contrast(1.15)', display: 'block' }}
            />
          </div>
          <div style={{ padding: 'clamp(20px, 4vw, 40px)', display: 'grid', gap: 18 }}>
            <p className="meta accent" style={{ margin: 0 }}>Katalog No. 001 — Edisi Digital</p>
            <h1 className="display" style={{ fontSize: 'clamp(48px, 9vw, 120px)' }}>CAÊSÂR</h1>
            <p style={{ fontSize: 'clamp(18px, 2.2vw, 24px)', maxWidth: '34ch', margin: 0, fontWeight: 700 }}>
              Prompt AI yang sudah diuji untuk ChatGPT, Claude, Gemini, DeepSeek, Qwen, dan model AI lainnya.
            </p>
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
              <Link to="/katalog" className="btn-solid">Lihat Katalog</Link>
              <Link to="/daftar" className="btn-ghost">Daftar Akun</Link>
            </div>
          </div>
        </motion.article>
      </section>

      <div className="marquee-wrap" aria-hidden="true" style={{ marginTop: 56 }}>
        <div className="marquee-track">
          {row.map((c, i) => (
            <span key={i} className="marquee-item">
              {c} <Sparkle style={{ width: 28, height: 28, verticalAlign: 'middle' }} />
            </span>
          ))}
        </div>
      </div>

      <section className="section container">
        <p className="meta">Tentang katalog</p>
        <p style={{ fontSize: 'clamp(22px, 3vw, 34px)', maxWidth: '30ch', fontWeight: 700, margin: '12px 0 0' }}>
          Setiap produk punya contoh input dan output nyata. Tidak ada janji ajaib.
        </p>
      </section>
    </>
  );
}
