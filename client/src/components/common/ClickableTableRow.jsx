export default function ClickableTableRow({ onOpen, label, disabled = false, className = '', children, ...props }) {
  return <tr {...props} className={`clickable-record-row ${className}`} tabIndex={disabled ? -1 : 0} aria-label={label} aria-disabled={disabled || undefined}
    onClick={event => {
      if (disabled || event.target.closest('a,button,input,select,textarea,summary,[role="button"]') || window.getSelection()?.toString()) return;
      event.currentTarget.focus(); onOpen();
    }} onKeyDown={event => {
      if (!disabled && event.target === event.currentTarget && ['Enter',' '].includes(event.key)) { event.preventDefault(); onOpen(); }
    }}>{children}</tr>;
}
export function RecordRowHint({ pending = false }) {
  return <span className={`record-row-hint${pending ? ' is-review' : ''}`}>{pending ? 'Review required' : 'View details'} <span aria-hidden="true">→</span></span>;
}
