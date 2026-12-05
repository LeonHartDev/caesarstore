import { Link } from 'react-router-dom';
import Sparkle from '../components/Sparkle.jsx';
import { waLink } from '../config/contact.js';

const CONTENT = {
  tentang: {
    title: 'Tentang',
    body: [
      'Caêsâr adalah toko produk digital untuk membantu kamu bekerja dan berkarya dengan bantuan AI. Jelajahi katalog untuk menemukan produk yang sesuai dengan kebutuhanmu.',
      'Baca deskripsi setiap produk untuk mengetahui isi, format, dan cara penggunaannya sebelum membeli. Hasil penggunaan AI dapat berbeda dan tetap perlu diperiksa oleh pengguna.',
      'Ada pertanyaan tentang produk atau pesanan? Hubungi kami melalui WhatsApp; kami siap membantu.',
    ],
  },
  kontak: {
    title: 'Kontak',
    body: ['Pertanyaan produk, pembayaran, dan unduhan bisa dikirim lewat WhatsApp.'],
  },
};

export default function Static({ kind }) {
  const c = CONTENT[kind];
  return (
    <section className="section container">
      <p className="meta">Caêsâr</p>
      <h1 className="display" style={{ fontSize: 'clamp(48px, 8vw, 110px)' }}>{c.title}</h1>
      <Sparkle style={{ width: 22, height: 22, margin: '20px 0' }} />
      <div style={{ display: 'grid', gap: 14, maxWidth: '62ch' }}>
        {c.body.map((p, i) => <p key={i} style={{ margin: 0 }}>{p}</p>)}
      </div>
      {kind === 'kontak' && (
        <p style={{ marginTop: 24 }}>
          <a className="btn-solid" href={waLink('Halo Caêsâr, saya ingin bertanya.')} rel="noopener noreferrer">Chat WhatsApp</a>
        </p>
      )}
      <p style={{ marginTop: 32 }}><Link to="/katalog">Lihat katalog</Link></p>
    </section>
  );
}
