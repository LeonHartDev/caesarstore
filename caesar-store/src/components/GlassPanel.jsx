import { forwardRef } from 'react';

// The single glass primitive. Level 1: navbar / modal (`strong`).
// Level 2: product cards and content panels. Never nest more than two.
const GlassPanel = forwardRef(function GlassPanel(
  { as: Tag = 'div', className = '', strong = false, children, ...rest },
  ref,
) {
  return (
    <Tag ref={ref} className={`glass${strong ? ' glass--strong' : ''} ${className}`.trim()} {...rest}>
      {children}
    </Tag>
  );
});

export default GlassPanel;
