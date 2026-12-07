import { useEffect } from 'react';
import { CircleX, X } from 'lucide-react';

// Floating success message: a check mark that draws itself, a short line of text, and a thin timer bar. Closes itself after `duration`.
// `onDone` must be a stable callback. Mount it with a fresh `key` per message so the animation restarts.
export default function SuccessNotice({ title, message, onDone, duration = 6000, variant = 'success' }) {
  const isError = variant === 'error';
  useEffect(() => {
    const timer = setTimeout(onDone, duration);
    return () => clearTimeout(timer);
  }, [onDone, duration]);
  return <div className={`success-notice${isError ? ' success-notice--error' : ''}`} role="status" style={{ '--notice-duration': `${duration}ms` }}>
    {isError ? <CircleX className="success-notice-mark" aria-hidden="true" /> : <svg className="success-notice-mark" viewBox="0 0 52 52" aria-hidden="true">
      <circle className="success-notice-ring" cx="26" cy="26" r="23" />
      <circle className="success-notice-circle" cx="26" cy="26" r="23" pathLength="1" />
      <path className="success-notice-check" d="M15 27.5l8 8 15-17" pathLength="1" />
    </svg>}
    <div className="success-notice-text"><strong>{title}</strong><span>{message}</span></div>
    <button type="button" className="success-notice-close" aria-label="Dismiss message" onClick={onDone}><X size={16} aria-hidden="true" /></button>
    <span className="success-notice-timer" aria-hidden="true" />
  </div>;
}
