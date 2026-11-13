import { AlertCircle, Inbox, LoaderCircle, SearchX } from 'lucide-react';

// Feedback explains what happened and offers recovery only when there is a useful action.
export default function PortalState({ title, description, tone = 'empty', actionLabel, onAction }) {
  const Icon = { empty:Inbox, filtered:SearchX, error:AlertCircle, loading:LoaderCircle }[tone] || Inbox;
  return <div className={`portal-state portal-state--${tone}`} role={tone === 'error' ? 'alert' : 'status'}>
    <span className="portal-state-icon"><Icon size={20} aria-hidden="true" /></span>
    <div className="portal-state-copy"><p className="portal-state-title">{title}</p>{description && <p>{description}</p>}
      {onAction && actionLabel && <button type="button" className="portal-text-action" onClick={onAction}>{actionLabel}</button>}
    </div>
  </div>;
}
