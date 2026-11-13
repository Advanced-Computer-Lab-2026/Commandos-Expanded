import PortalSelect from '../common/PortalSelect';
import { eligibleSlotMajors, defaultSlotMajor, normalizeSlotMajor } from '../../utils/slotMajor';

export default function SlotMajorSelect({ groups, value, onChange }) {
  const allowed = eligibleSlotMajors(groups);
  const selected = value == null || value === ''
    ? defaultSlotMajor(groups) || '' : normalizeSlotMajor(value) || '';
  return <label>Major
    <PortalSelect label="Major" required value={allowed.includes(selected) ? selected : ''} onChange={event => onChange(event.target.value)}>
      <option value="">Choose a major</option>
      {allowed.map(major => <option key={major} value={major}>
        {major === 'CS' ? 'MET' : major === 'Both' ? 'MET and DMET' : 'DMET'}
      </option>)}
    </PortalSelect>
  </label>;
}
