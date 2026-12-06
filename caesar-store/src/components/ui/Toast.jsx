export default function Toast({ toast, onClose }) {
  if (!toast) return null;
  return (
    <div className={`toast toast--${toast.tone ?? 'ok'}`} role={toast.tone === 'error' ? 'alert' : 'status'}>
      <span>{toast.message}</span>
      <button type="button" className="toast-close" onClick={onClose} aria-label="Dismiss message">×</button>
    </div>
  );
}
