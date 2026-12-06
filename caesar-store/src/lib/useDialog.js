import { useEffect } from 'react';

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled])';

// Keeps Tab and Shift+Tab inside an open overlay.
export function trapTab(e, container) {
  if (e.key !== 'Tab' || !container) return;
  const focusables = container.querySelectorAll(FOCUSABLE);
  if (!focusables.length) return;
  const first = focusables[0];
  const last = focusables[focusables.length - 1];
  if (e.shiftKey && document.activeElement === first) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && document.activeElement === last) {
    e.preventDefault();
    first.focus();
  }
}

// Escape closes, focus starts on the safe control, and returns to the trigger on close.
export function useDialog(ref, onClose, initialFocusRef) {
  useEffect(() => {
    const previous = document.activeElement;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
      else trapTab(e, ref.current);
    };
    document.addEventListener('keydown', onKey);
    const t = setTimeout(() => (initialFocusRef?.current || ref.current)?.focus(), 0);
    return () => {
      clearTimeout(t);
      document.removeEventListener('keydown', onKey);
      if (previous instanceof HTMLElement) previous.focus?.();
    };
  }, [ref, onClose, initialFocusRef]);
}
