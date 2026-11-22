export default function SavePrivateDraftButton({ onSave, busy = false, disabled = false, planningLayout = false }) {
  if (planningLayout) return <div className="plan-save-actions">
    <button type="button" className="secondary" disabled={busy || disabled} onClick={() => onSave(true)}>Validate complete plan</button>
    <button type="button" className="primary" disabled={busy || disabled} onClick={() => onSave(false)}>{busy ? 'Saving...' : 'Save private draft'}</button>
  </div>;
  return <div className="actions" style={{ marginTop: 0 }}>
    <button type="button" className="secondary" disabled={busy || disabled} onClick={() => onSave(false)}>{busy ? 'Saving...' : 'Save unfinished private draft'}</button>
    <button type="button" className="primary" disabled={busy || disabled} onClick={() => onSave(true)}>Validate and save complete draft</button>
  </div>;
}
