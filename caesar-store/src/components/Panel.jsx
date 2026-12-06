import { forwardRef } from 'react';

const Panel = forwardRef(function Panel({ as: Tag = 'div', className = '', children, ...rest }, ref) {
  return <Tag ref={ref} className={`panel ${className}`} {...rest}>{children}</Tag>;
});

export default Panel;
