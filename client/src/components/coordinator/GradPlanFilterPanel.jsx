import MultiFilterSelect from '../common/MultiFilterSelect';
import GradPlanSearchBar from './GradPlanSearchBar';
import { useRef } from 'react';
import { useResource } from '../admin/adminHooks';
import { getGraduationPlanAdvisors } from '../../api/gradPlanGovernanceApi';
import { formatDate } from '../../utils/presentation';

const loadAdvisors = (_query, signal) => getGraduationPlanAdvisors(signal);
export default function GradPlanFilterPanel({ filters, onChange, onClear, searchText, onSearchChange }) {
  const advisors = useResource(loadAdvisors);
  const dateInput = useRef(null);
  function dateChanged(event) {
    const input = event.currentTarget;
    if (!input.validity.valid || input.validity.badInput) return;
    if (input.value && !/^[1-9]\d{3}-\d{2}-\d{2}$/.test(input.value)) return;
    onChange('submittedDate', input.value);
  }
  return <section className="graduation-plan-filters" aria-label="Search and filter graduation plans">
    <GradPlanSearchBar searchText={searchText} onChange={onSearchChange} />
    <MultiFilterSelect label="Status" value={filters.status || []} options={['Submitted', 'Accepted', 'Rejected'].map(value => ({ value, label: value }))} onChange={value => onChange('status', value)} />
    <MultiFilterSelect label="Advisor" value={filters.advisorId || []} options={(advisors.data?.advisors || []).map(advisor => ({ value: advisor._id, label: advisor.fullName }))} onChange={value => onChange('advisorId', value)} />
    <label className="graduation-plan-submitted-date">Submission date (Cairo)
      <input ref={dateInput} key={filters.submittedDate || ''} type="date" min="1000-01-01" max="9999-12-31" aria-label="Submission date in Cairo" defaultValue={filters.submittedDate || ''} onChange={dateChanged} onBlur={dateChanged} />
    </label>
    <button type="button" className="secondary" onClick={() => { if (dateInput.current) dateInput.current.value = ''; onClear(); }}>Clear all</button>
    {advisors.loading && <p className="graduation-plan-filter-note" role="status">Loading advisor options...</p>}
    {advisors.error && <p className="graduation-plan-filter-note" role="alert">Advisor options could not be loaded. <button type="button" className="text-button" onClick={advisors.reload}>Retry</button></p>}
    {filters.submittedDate && <p className="graduation-plan-filter-note">Showing submissions on {formatDate(filters.submittedDate)} in Africa/Cairo.</p>}
  </section>;
}
