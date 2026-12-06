import { Link } from 'react-router-dom';
import { rupiah } from '../config/contact.js';

export default function ProductCard({ product }) {
  const models = product.ai_models || [];
  return (
    <Link to={`/produk/${product.slug}`} className="product-card">
      {product.image_url ? (
        <img src={product.image_url} alt={`Sampul ${product.name}`} width={640} height={480} loading="lazy" />
      ) : (
        <span className="no-image">Tanpa gambar</span>
      )}
      <span className="meta">No. {String(product.release_number).padStart(3, '0')} · {product.category}</span>
      <strong>{product.name}</strong>
      {models.length > 0 && <span>{models.map((m) => <span key={m} className="tag">{m}</span>)}</span>}
      <span className="price">{rupiah(product.price)}</span>
    </Link>
  );
}
