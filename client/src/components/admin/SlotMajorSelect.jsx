import { allowedSlotMajors, offeringMajorLabel, offeringSlotMajorError } from '../../utils/offeringValidation';
export default function SlotMajorSelect({ value, onChange, course, groups = [] }) {
  const allowed = allowedSlotMajors(course, groups);
  const error = value ? offeringSlotMajorError(value, course, groups) : '';
  return <label>Major<select required value={value || ''} aria-invalid={!!error || undefined} style={{ borderColor: error ? 'var(--danger)' : undefined }} onChange={event => onChange(event.target.value)}>
    <option value="">Select major...</option>{['CS', 'DMET', 'Both'].map(major => <option key={major} value={major} disabled={!allowed.includes(major)}>{offeringMajorLabel(major)}</option>)}
  </select>{error && <span className="form-error" role="alert">{error}</span>}</label>;
}
