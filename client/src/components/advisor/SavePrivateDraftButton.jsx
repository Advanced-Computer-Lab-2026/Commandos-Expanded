export default function SavePrivateDraftButton({ onSave, busy = false, disabled = false }) {
  return <div className="actions" style={{ marginTop: 16 }}>
    <button type="button" className="secondary" disabled={busy || disabled} onClick={() => onSave(false)}>{busy ? 'Saving...' : 'Save unfinished private draft'}</button>
    <button type="button" className="primary" disabled={busy || disabled} onClick={() => onSave(true)}>Validate and save complete draft</button>
  </div>;
}
