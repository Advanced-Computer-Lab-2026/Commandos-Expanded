import { statusTone } from '../../utils/presentation';
export default function StatusBadge({ children, status = typeof children === 'string' ? children : '', tone = statusTone(status) }) {
  return <span className={`portal-status portal-status--${tone}`}>{children || status || 'Unavailable'}</span>;
}
