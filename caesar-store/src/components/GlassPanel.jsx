import { forwardRef } from 'react';

// The navbar is the only glass surface: it has to stay readable while content scrolls beneath it.
const GlassPanel = forwardRef(function GlassPanel({ as: Tag = 'div', className = '', children, ...rest }, ref) {
  return <Tag ref={ref} className={`glass ${className}`} {...rest}>{children}</Tag>;
});

export default GlassPanel;
