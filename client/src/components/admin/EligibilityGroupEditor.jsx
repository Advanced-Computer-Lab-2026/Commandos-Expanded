import PortalSelect from '../common/PortalSelect';
import { offeringMajorLabel } from '../../utils/offeringValidation';
const MAJORS = ['CS', 'DMET', 'Both'];

export default function EligibilityGroupEditor({ groups = [], onChange, courseMajor = 'Both', recommendedSemester = 1, invalidFields = [] }) {
  const allowedMajors = MAJORS;
  const addGroup = () => onChange([...groups, {
    major: ['CS', 'DMET'].includes(courseMajor) ? courseMajor : 'Both',
    semester: recommendedSemester || 1,
  }]);

  return (
    <div className="eligibility-group-editor">
      <div className="eligibility-group-heading">
        <div><strong>Eligible major and semester</strong><p className="help">Students in these groups can take this offering.</p></div>
        <button type="button" className="secondary" onClick={addGroup}>Add group</button>
      </div>
      {!groups.length && <p className="help">No eligibility groups selected. Add at least one group.</p>}
      {groups.map((group, index) => <div className="eligibility-group-row" key={`${index}-${group.major}-${group.semester}`}>
        <label>Major
          <PortalSelect label="Major" aria-invalid={invalidFields.includes('majors') || undefined} style={{ borderColor: invalidFields.includes('majors') ? 'var(--danger)' : undefined }} value={group.major || 'Both'} onChange={event => onChange(groups.map((item, i) => i === index ? { ...item, major: event.target.value } : item))}>
            {[...new Set([...allowedMajors, group.major].filter(Boolean))].map(major => <option value={major} key={major}>{offeringMajorLabel(major)}</option>)}
          </PortalSelect>
        </label>
        <label>Semester
          <PortalSelect label="Semester" aria-invalid={invalidFields.includes('semesters') || undefined} style={{ borderColor: invalidFields.includes('semesters') ? 'var(--danger)' : undefined }} value={group.semester || ''} onChange={event => onChange(groups.map((item, i) => i === index ? { ...item, semester: Number(event.target.value) } : item))}>
            <option value="">Select semester</option>
            {Array.from({ length: 10 }, (_, i) => i + 1).map(semester => <option value={semester} key={semester}>Semester {semester}</option>)}
          </PortalSelect>
        </label>
        <button type="button" className="text-button eligibility-group-remove" aria-label={`Remove eligible group ${index + 1}`} onClick={() => onChange(groups.filter((_, i) => i !== index))}>Remove</button>
      </div>)}
    </div>
  );
}
