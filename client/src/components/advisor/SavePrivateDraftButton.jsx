export default function SavePrivateDraftButton({ onSave, busy = false, disabled = false, compact = false }) {
  return <div className="actions" style={{ marginTop: 0 }}>
    <button type="button" className="secondary" disabled={busy || disabled} onClick={() => onSave(false)}>{busy ? 'Saving...' : compact ? 'Save draft' : 'Save unfinished private draft'}</button>
    <button type="button" className="primary" disabled={busy || disabled} onClick={() => onSave(true)}>{compact ? 'Validate & save complete' : 'Validate and save complete draft'}</button>
  </div>;
}
