import { AlertCircle, Info, Inbox, LoaderCircle, SearchX } from 'lucide-react';

// Feedback explains what happened and offers recovery only when there is a useful action.
export default function PortalState({ title, description, tone = 'empty', compact = false, actionLabel, onAction, actionClassName = 'portal-text-action', children }) {
  const Icon = { empty:Inbox, filtered:SearchX, error:AlertCircle, loading:LoaderCircle, info:Info }[tone] || Inbox;
  return <div className={`portal-state portal-state--${tone}${compact ? ' portal-state--compact' : ''}`} role={tone === 'error' ? 'alert' : 'status'}>
    <span className="portal-state-icon"><Icon size={20} aria-hidden="true" /></span>
    <div className="portal-state-copy"><h3>{title}</h3>{description && <p>{description}</p>}
      {children}
      {onAction && actionLabel && <button type="button" className={actionClassName} onClick={onAction}>{actionLabel}</button>}
    </div>
  </div>;
}
