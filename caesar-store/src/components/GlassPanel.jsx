import { useRef } from 'react';

// Permukaan liquid glass reusable. Highlight kursor hanya untuk mouse (desktop).
export default function GlassPanel({ as: Tag = 'div', className = '', highlight = true, children, ...rest }) {
  const ref = useRef(null);

  const onPointerMove = (e) => {
    if (!highlight || e.pointerType !== 'mouse' || !ref.current) return;
    const r = ref.current.getBoundingClientRect();
    ref.current.style.setProperty('--mx', `${e.clientX - r.left}px`);
    ref.current.style.setProperty('--my', `${e.clientY - r.top}px`);
  };

  return (
    <Tag ref={ref} className={`glass ${className}`} onPointerMove={onPointerMove} {...rest}>
      {children}
    </Tag>
  );
}
