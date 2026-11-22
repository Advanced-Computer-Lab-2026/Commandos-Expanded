import { useContext, useEffect, useRef, useState } from 'react';
import { AuthContext } from '../../context/authSession';
import { Check, RefreshCw } from 'lucide-react';
import { WORKSPACE_REFRESH_EVENT } from './useWorkspaceRefresh';

const MIN_SPIN_MS = 800; // long enough to be seen even when the reload is instant
const DONE_MS = 1400;

// A page's Refresh button. It runs the page's own reload (`onClick`) and tells every panel on the page to reload too.
// Use it once per page header, never inside a panel. It shows just the symbol by default (the label stays as the accessible name and tooltip); pass `iconOnly={false}` to show the word too.
// While it works the icon spins and a thin bar runs across the top of the window; it then shows a check mark briefly.
export default function RefreshButton({ label = 'Refresh', disabled, onClick, iconOnly = true, ...props }) {
  const [phase, setPhase] = useState('idle'); // idle | refreshing | done
  const startedAt = useRef(0);
  const auth = useContext(AuthContext);

  function refresh(event) {
    onClick?.(event);
    window.dispatchEvent(new CustomEvent(WORKSPACE_REFRESH_EVENT));
    startedAt.current = Date.now();
    setPhase('refreshing');
  }

  // Refreshing ends once the page is no longer busy (when it reports that) and the minimum time has passed.
  useEffect(() => {
    if (phase !== 'refreshing' || disabled) return undefined;
    const timer = setTimeout(() => setPhase('done'), Math.max(0, MIN_SPIN_MS - (Date.now() - startedAt.current)));
    return () => clearTimeout(timer);
  }, [phase, disabled]);
  useEffect(() => {
    if (phase !== 'done') return undefined;
    const timer = setTimeout(() => setPhase('idle'), DONE_MS);
    return () => clearTimeout(timer);
  }, [phase]);
  useEffect(() => {
    if (phase !== 'refreshing') return undefined;
    document.documentElement.dataset.refreshing = 'true';
    return () => { delete document.documentElement.dataset.refreshing; };
  }, [phase]);

  const text = phase === 'refreshing' ? 'Refreshing…' : phase === 'done' ? 'Updated' : 'Refresh';
  if (['Administrator', 'Coordinator', 'Advisor', 'Advising Student'].includes(auth?.user?.role)) return null;
  return <button {...props} type="button" className={`portal-refresh${iconOnly ? ' is-icon-only' : ''}${phase === 'idle' ? '' : ` is-${phase}`}`}
    aria-label={label} title={phase === 'done' ? 'Page updated' : label} disabled={disabled} onClick={refresh}>
    {phase === 'done' ? <Check size={15} aria-hidden="true" /> : <RefreshCw size={15} className="portal-refresh-icon" aria-hidden="true" />}
    {!iconOnly && <span>{text}</span>}
    <span className="sr-only" role="status">{phase === 'refreshing' ? 'Refreshing' : phase === 'done' ? 'Page updated' : ''}</span>
  </button>;
}
