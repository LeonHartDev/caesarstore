import { Link } from 'react-router-dom';
import { waLink, STORE_NAME } from '../config/contact.js';

export default function Footer() {
  return (
    <footer className="footer">
      <div className="container footer-grid">
        <div>
          <div className="footer-rule" aria-hidden="true" />
          <p className="display" style={{ fontSize: 28, margin: '8px 0 0' }}>Caêsâr</p>
          <p className="muted" style={{ maxWidth: '36ch' }}>Paket prompt AI digital. Format PDF dan teks siap salin.</p>
        </div>
        <div style={{ display: 'grid', gap: 8 }}>
          <span className="meta">Tautan</span>
          <Link to="/katalog">Katalog</Link>
          <Link to="/tentang">Tentang</Link>
          <Link to="/developer">Developer</Link>
          <Link to="/kontak">Kontak</Link>
        </div>
        <div style={{ display: 'grid', gap: 8 }}>
          <span className="meta">Hubungi</span>
          <a href={waLink('Halo Caêsâr, saya ingin bertanya.')} rel="noopener noreferrer">WhatsApp</a>
          <p className="muted" style={{ margin: 0, fontSize: 14 }}>© {new Date().getFullYear()} {STORE_NAME}. Hak cipta dilindungi.</p>
        </div>
      </div>
    </footer>
  );
}
