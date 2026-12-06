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
    title: 'Kebijakan Privasi',
    body: [
      'Caêsâr menggunakan email akun dan informasi profil kamu untuk memberi akses ke akun serta membantu jika ada masalah. Data profil bisa kamu ubah di halaman Profil.',
      'Catatan pembelian dipakai untuk mengelola pesanan dan memberi bantuan. Kami memakai Supabase untuk layanan akun dan basis data, serta Vercel untuk meng-host situs ini.',
      'Jika kamu menghubungi kami lewat WhatsApp, informasi yang kamu kirim diproses melalui WhatsApp. Jangan mengirim password atau data sensitif lain di chat.',
      'Untuk bertanya tentang data kamu atau meminta bantuan terkait akun, hubungi kami lewat halaman Kontak. Catatan pesanan mungkin perlu disimpan untuk pembukuan.',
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
      <h1 className="display page-title">{c.title}</h1>
      <div className="prose">
        {c.body.map((p, i) => <p key={i}>{p}</p>)}
      </div>
      <div className="static-actions">
        {kind === 'kontak' && (
          <a className="btn-solid" href={waLink('Halo Caêsâr, saya ingin bertanya.')} rel="noopener noreferrer">Chat WhatsApp</a>
        )}
        <Link to="/katalog" className="text-link">Lihat katalog</Link>
      </div>
    </section>
  );
}
