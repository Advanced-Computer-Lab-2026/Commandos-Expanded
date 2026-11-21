export default function SavePrivateDraftButton({ onSave, busy = false, disabled = false }) {
  return <div className="planner-save-actions" aria-label="Save private draft">
    <button type="button" className="secondary" disabled={busy || disabled} onClick={() => onSave(false)}>{busy ? 'Saving...' : 'Save unfinished draft'}</button>
    <button type="button" className="primary" disabled={busy || disabled} onClick={() => onSave(true)}>Validate & save complete draft</button>
  </div>;
}
