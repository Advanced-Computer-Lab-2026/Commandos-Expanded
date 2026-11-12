import { RefreshCw } from 'lucide-react';
export default function RefreshButton({ label = 'Refresh', disabled, ...props }) {
  return <button {...props} type="button" className="portal-refresh" aria-label={label} title={label} disabled={disabled}>
    <RefreshCw size={15} aria-hidden="true" /><span>Refresh</span>
  </button>;
}
