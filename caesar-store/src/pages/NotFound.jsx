import { Link } from 'react-router-dom';

export default function NotFound() {
  return (
    <section className="container section" style={{ maxWidth: 620, textAlign: 'center' }}>
      <p className="eyebrow">404</p>
      <h1 className="h1">Nothing at this address</h1>
      <p className="lead" style={{ marginInline: 'auto' }}>
        The page may have moved, or the link is older than the catalog.
      </p>
      <div className="row" style={{ justifyContent: 'center', marginTop: 8 }}>
        <Link to="/" className="btn btn--solid">Back home</Link>
        <Link to="/catalog" className="btn btn--ghost">Browse catalog</Link>
      </div>
    </section>
  );
}
