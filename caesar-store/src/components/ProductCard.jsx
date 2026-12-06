import { Link } from 'react-router-dom';
import GlassPanel from './GlassPanel.jsx';
import { rupiah } from '../config/site.js';
import { formatSeCoin } from '../config/secoin.js';

// Product card — glass level 2. Prices shown in SeCoin and rupiah.
export default function ProductCard({ product, href }) {
  const to = href ?? `/product/${product.slug}`;
  return (
    <GlassPanel as="article" className="card">
      <Link to={to} className="card-img" aria-hidden="true" tabIndex={-1}>
        {product.image_url
          ? <img src={product.image_url} alt="" loading="lazy" />
          : <div className="card-img card-img--empty">No cover</div>}
      </Link>
      <div className="card-meta">
        <span>{product.category}</span>
        {product.sales_count > 0 && <span>{product.sales_count} sold</span>}
      </div>
      <h3 className="card-title">
        <Link to={to} style={{ textDecoration: 'none' }}>{product.name}</Link>
      </h3>
      {product.description && (
        <p className="muted" style={{ margin: 0, fontSize: 14, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
          {product.description}
        </p>
      )}
      <div className="card-price">
        <strong>{rupiah(product.price)}</strong>
        {product.secoin_price ? <span>{formatSeCoin(product.secoin_price)} SC</span> : <span>Coming soon</span>}
      </div>
    </GlassPanel>
  );
}
