import { Link } from 'react-router-dom';
import { STORE_NAME, waLink, SUPPORT_EMAIL } from '../config/site.js';

export default function Footer() {
  return (
    <footer className="footer">
      <div className="container footer-grid">
        <div>
          <div className="footer-brand">
            <img src="/logo.png" alt="" width={26} height={26} className="brand-logo" />
            {STORE_NAME}
          </div>
          <p className="muted" style={{ maxWidth: '38ch', margin: '10px 0 0', fontSize: 14 }}>
            Tested AI prompt packs for ChatGPT, Claude, Gemini, DeepSeek and more.
            Pay with SeCoin or QRIS. Read once, use forever.
          </p>
        </div>
        <div className="footer-col">
          <span className="eyebrow">Store</span>
          <Link to="/catalog">Catalog</Link>
          <Link to="/wishlist">Wishlist</Link>
          <Link to="/account">Account</Link>
          <Link to="/about">About</Link>
        </div>
        <div className="footer-col">
          <span className="eyebrow">Help</span>
          <Link to="/support">Support &amp; FAQ</Link>
          <Link to="/privacy">Privacy policy</Link>
          <Link to="/terms">Terms</Link>
          <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>
          <a href={waLink(`Hello ${STORE_NAME}, I need help with my account.`)} target="_blank" rel="noopener noreferrer">
            WhatsApp support
          </a>
        </div>
      </div>
      <div className="container" style={{ marginTop: 32 }}>
        <hr className="divider" />
        <p className="muted" style={{ fontSize: 12, marginTop: 16 }}>
          © {new Date().getFullYear()} {STORE_NAME}. All prices in Indonesian rupiah. Digital products are not refundable
          after the prompt is revealed, except where the law requires it.
        </p>
      </div>
    </footer>
  );
}
