// One shared material for prominent surfaces. The reflection is fixed to the light source.
export default function GlassPanel({ as: Tag = 'div', className = '', highlight: _highlight, children, ...rest }) {
  return <Tag className={`glass ${className}`} {...rest}>{children}</Tag>;
}
