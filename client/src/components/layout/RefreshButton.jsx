import { RefreshCw } from 'lucide-react';
import { WORKSPACE_REFRESH_EVENT } from './useWorkspaceRefresh';

// A page's Refresh button. It runs the page's own reload (`onClick`) and tells every panel on the page to reload too.
// Use it once per page header, never inside a panel.
export default function RefreshButton({ label = 'Refresh', disabled, onClick, ...props }) {
  function refresh(event) {
    onClick?.(event);
    window.dispatchEvent(new CustomEvent(WORKSPACE_REFRESH_EVENT));
  }
  return <button {...props} type="button" className="portal-refresh" aria-label={label} title={label} disabled={disabled} onClick={refresh}>
    <RefreshCw size={15} aria-hidden="true" /><span>Refresh</span>
  </button>;
}
