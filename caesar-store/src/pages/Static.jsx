import { Link } from 'react-router-dom';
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
  privacy: {
    title: 'Privacy Policy',
    body: [
      'Caêsâr uses your account email and profile information to provide account access and support. You can update your profile in the account editor.',
      'Purchase records are used to manage orders and provide support. We use Supabase for account and database services and Vercel to host this website.',
      'If you contact us on WhatsApp, information you send is handled through WhatsApp. Please do not send passwords or other sensitive credentials in chat.',
      'To ask about your data or request help with your account, contact us through the Contact page. Order records may need to be retained for bookkeeping.',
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
      <div className="section-rule" aria-hidden="true" />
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
