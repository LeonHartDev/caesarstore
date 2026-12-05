// Shared skeleton / empty / error states so every page is predictable.
export function Skeleton({ width = '100%', height = 14, radius = 8, className = '', style }) {
  return (
    <span
      className={`skeleton ${className}`}
      style={{ display: 'block', width, height, borderRadius: radius, ...style }}
      aria-hidden="true"
    />
  );
}

export function CardSkeleton() {
  return (
    <div className="glass card" aria-hidden="true">
      <Skeleton height={150} radius={10} />
      <Skeleton width="42%" height={10} />
      <Skeleton width="82%" height={18} />
      <Skeleton width="56%" height={14} />
    </div>
  );
}

export function PageSkeleton({ rows = 3 }) {
  return (
    <div className="stack-lg" aria-busy="true" aria-label="Loading">
      <div className="stack">
        <Skeleton width={140} height={10} />
        <Skeleton width="min(520px, 80%)" height={46} radius={12} />
      </div>
      <div className="stat-grid">
        {Array.from({ length: rows }, (_, i) => <Skeleton key={i} height={96} radius={16} />)}
      </div>
    </div>
  );
}

export function EmptyState({ title, children, action }) {
  return (
    <div className="empty">
      <h3 className="h3">{title}</h3>
      {children && <p style={{ margin: 0 }}>{children}</p>}
      {action}
    </div>
  );
}

export function ErrorState({ title = 'Something went wrong', children, onRetry }) {
  return (
    <div className="notice notice--accent" role="alert">
      <div>
        <strong>{title}</strong>
        {children && <span className="muted">{children}</span>}
        {onRetry && (
          <div style={{ marginTop: 10 }}>
            <button type="button" className="btn btn--sm" onClick={onRetry}>Try again</button>
          </div>
        )}
      </div>
    </div>
  );
}

export function Toast({ message }) {
  if (!message) return null;
  return <div className="toast" role="status">{message}</div>;
}
