import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { supabase } from '../../lib/supabase.js';
import { formatDateTime, rupiah } from '../../config/site.js';
import { formatSeCoin } from '../../config/secoin.js';
import { readPrompt } from '../../lib/secoin.js';
import { loadPurchases } from '../../lib/library.js';
import { getCaptchaProof } from '../../lib/captcha.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useAccount } from '../../context/AccountContext.jsx';
import { EmptyState, Skeleton } from '../ui/State.jsx';
import Modal from '../ui/Modal.jsx';

function CopyButton({ text }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className="btn btn--sm btn--ghost"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
        } catch {
          setCopied(false);
        }
      }}
    >
      {copied ? 'Copied' : 'Copy prompt'}
    </button>
  );
}

function PromptViewer({ purchase, onClose }) {
  const [content, setContent] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    readPrompt(purchase.product_id).then(({ data, error: rpcError }) => {
      if (!alive) return;
      if (rpcError || !data?.content) setError('The prompt could not be loaded. Try again from your purchases.');
      else setContent(data.content);
    });
    return () => { alive = false; };
  }, [purchase.product_id]);

  return (
    <Modal title={purchase.product?.name ?? 'Your prompt'} onClose={onClose} id="prompt" footer={<CopyButton text={content ?? ''} />}>
      {error && <p className="error" role="alert">{error}</p>}
      {!error && content === null && (
        <div className="stack">
          <Skeleton height={16} /><Skeleton height={16} width="92%" /><Skeleton height={16} width="76%" />
        </div>
      )}
      {content && (
        <>
          <pre className="prompt-full" tabIndex={0}>{content}</pre>
          <p className="muted" style={{ fontSize: 12, margin: 0 }}>
            Keep this private. Sharing purchased prompts breaks the licence.
          </p>
        </>
      )}
    </Modal>
  );
}

export default function PurchasesTab() {
  const { user, emailVerified } = useAuth();
  const { refresh } = useAccount();
  const [params] = useSearchParams();
  const [items, setItems] = useState(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(null);
  const [review, setReview] = useState(null);
  const [reviewed, setReviewed] = useState(new Set());

  const justBought = params.get('order');

  const load = useCallback(async () => {
    if (!user) return;
    setError('');
    const { error: loadFailure, rows } = await loadPurchases(user.id);
    if (loadFailure) {
      setError('Your purchases could not load. Please refresh.');
      return;
    }
    const { data: reviews } = await supabase.from('reviews').select('product_id');
    setItems(rows);
    setReviewed(new Set((reviews ?? []).map((row) => row.product_id)));
  }, [user]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (justBought) refresh();
  }, [justBought, refresh]);

  if (error) return <div className="notice notice--accent" role="alert">{error}</div>;

  return (
    <>
      <div className="section-head" style={{ marginBottom: 0 }}>
        <div>
          <p className="eyebrow">Library</p>
          <h2 className="h2" style={{ fontSize: 'clamp(24px, 3vw, 34px)' }}>Your purchases</h2>
          <p>Every pack stays here. Copy the prompt any time.</p>
        </div>
      </div>

      {justBought && (
        <div className="notice notice--ok" role="status">
          Payment complete. Your prompt is unlocked below.
        </div>
      )}

      {items === null && (
        <div className="stack">{[0, 1].map((i) => <Skeleton key={i} height={92} radius={16} />)}</div>
      )}

      {items?.length === 0 && (
        <EmptyState
          title="Nothing here yet"
          action={<Link to="/catalog" className="btn btn--sm btn--solid">Browse catalog</Link>}
        >
          Buy your first pack and it lands here instantly.
        </EmptyState>
      )}

      {items?.map((purchase) => (
        <article key={purchase.product_id} className="order-card">
          <div className="order-thumb">
            {purchase.product?.image_url
              ? <img src={purchase.product.image_url} alt="" loading="lazy" />
              : <span>{(purchase.product?.name ?? 'P').slice(0, 1)}</span>}
          </div>
          <div className="order-body">
            <h3 className="h3" style={{ fontSize: 17 }}>
              <Link to={`/product/${purchase.product?.slug ?? ''}`} style={{ textDecoration: 'none' }}>
                {purchase.product?.name ?? 'Product removed'}
              </Link>
            </h3>
            <p className="muted" style={{ margin: 0, fontSize: 13 }}>
              {formatDateTime(purchase.created_at)} · {formatSeCoin(purchase.amount)} SC paid
            </p>
          </div>
          <div className="order-actions">
            <button
              type="button"
              className="btn btn--primary btn--sm"
              onClick={() => setOpen(purchase)}
              disabled={!emailVerified}
            >
              Open prompt
            </button>
            <button
              type="button"
              className="btn btn--sm"
              onClick={() => setReview(purchase)}
              disabled={!emailVerified || reviewed.has(purchase.product_id)}
            >
              {reviewed.has(purchase.product_id) ? 'Reviewed' : 'Write review'}
            </button>
          </div>
        </article>
      ))}

      {open && <PromptViewer purchase={open} onClose={() => setOpen(null)} />}
      {review && (
        <ReviewModal
          purchase={review}
          onClose={() => setReview(null)}
          onSaved={() => { setReviewed((prev) => new Set(prev).add(review.product_id)); setReview(null); }}
        />
      )}
    </>
  );
}

function ReviewModal({ purchase, onClose, onSaved }) {
  const [rating, setRating] = useState(5);
  const [body, setBody] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    if (body.trim().length < 20) return setError('Write at least 20 characters so the review is useful.');
    if (body.length > 1000) return setError('Keep the review under 1000 characters.');
    setBusy(true);
    try {
      const proof = await getCaptchaProof('review');
      const { error: rpcError } = await supabase.rpc('review_submit', {
        p_product: purchase.product_id,
        p_rating: rating,
        p_body: body.trim(),
        p_captcha: proof,
      });
      if (rpcError) {
        setError(/duplicate|already|unique/i.test(rpcError.message) ? 'You already reviewed this pack.' : 'The review could not be saved.');
        return;
      }
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The review could not be saved.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title={`Review ${purchase.product?.name ?? 'this pack'}`} onClose={onClose} id="review">
      <form className="form" onSubmit={submit}>
        <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
          <legend className="field-label">Rating</legend>
          <div className="row" role="radiogroup" aria-label="Rating">
            {[1, 2, 3, 4, 5].map((value) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={rating === value}
                aria-label={`${value} star${value > 1 ? 's' : ''}`}
                className="chip"
                aria-pressed={rating === value}
                onClick={() => setRating(value)}
              >
                {value}★
              </button>
            ))}
          </div>
        </fieldset>
        <label className="field-label">
          Your experience
          <textarea
            className="field"
            rows={5}
            maxLength={1000}
            value={body}
            onChange={(event) => setBody(event.target.value)}
            placeholder="What did you build with it? What worked well?"
          />
        </label>
        <span className="field-hint">{body.trim().length}/1000 · shown publicly with your username</span>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="row" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="btn btn--quiet btn--sm" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn btn--solid btn--sm" disabled={busy}>{busy ? 'Saving…' : 'Publish review'}</button>
        </div>
      </form>
    </Modal>
  );
}
