import { Link } from 'react-router-dom';
import { waLink, STORE_NAME } from '../config/contact.js';

export default function Footer() {
  return (
    <footer className="footer">
      <div className="container footer-grid">
        <div>
          <p className="display footer-brand">{STORE_NAME}</p>
          <p className="footer-note">Paket prompt AI digital. Format PDF dan teks siap salin.</p>
        </div>
        <nav className="footer-links" aria-label="Tautan situs">
          <span className="meta">Tautan</span>
          <Link to="/katalog">Katalog</Link>
          <Link to="/tentang">Tentang</Link>
          <Link to="/developer">Developer</Link>
          <Link to="/kontak">Kontak</Link>
        </nav>
        <div className="footer-links">
          <span className="meta">Hubungi</span>
          <a href={waLink('Halo Caêsâr, saya ingin bertanya.')} rel="noopener noreferrer">WhatsApp</a>
          <p className="footer-note">© {new Date().getFullYear()} {STORE_NAME}. Hak cipta dilindungi.</p>
        </div>
      </div>
    </footer>
  );
}
