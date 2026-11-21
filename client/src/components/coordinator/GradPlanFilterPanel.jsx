import MultiFilterSelect from '../common/MultiFilterSelect';
import { useState } from 'react';
import { RotateCcw, Search } from 'lucide-react';
import { useResource } from '../admin/adminHooks';
import { getGraduationPlanAdvisors } from '../../api/gradPlanGovernanceApi';
import { formatDate } from '../../utils/presentation';

const loadAdvisors = (_query, signal) => getGraduationPlanAdvisors(signal);
const emptyFilters = { status: [], advisorId: [], submittedDate: '' };

// Filters are staged: nothing is applied until "Apply filters" is pressed.
export default function GradPlanFilterPanel({ filters, onApply, onClear, loading }) {
  const advisors = useResource(loadAdvisors);
  const [values, setValues] = useState(() => ({ status: filters.status || [], advisorId: filters.advisorId || [], submittedDate: filters.submittedDate || '' }));
  const update = (key, value) => setValues(current => ({ ...current, [key]: value }));

  function dateChanged(event) {
    const input = event.currentTarget;
    if (!input.validity.valid || input.validity.badInput) return;
    if (input.value && !/^[1-9]\d{3}-\d{2}-\d{2}$/.test(input.value)) return;
    update('submittedDate', input.value);
  }
  function apply(event) {
    event.preventDefault();
    onApply({
      ...(values.status.length ? { status: values.status } : {}),
      ...(values.advisorId.length ? { advisorId: values.advisorId } : {}),
      ...(values.submittedDate ? { submittedDate: values.submittedDate } : {}),
    });
  }
  function clear() {
    setValues(emptyFilters);
    onClear();
  }

  return (
    <div className="toolbar-filter-panel" role="group" aria-label="Filter submitted graduation plans">
      <form className="toolbar-filter-form" onSubmit={apply}>
        <MultiFilterSelect label="Status" value={values.status} options={['Submitted', 'Accepted', 'Rejected'].map(value => ({ value, label: value }))} onChange={value => update('status', value)} />
        <MultiFilterSelect label="Advisor" value={values.advisorId} options={(advisors.data?.advisors || []).map(advisor => ({ value: advisor._id, label: advisor.fullName }))} onChange={value => update('advisorId', value)} />
        <label className="graduation-plan-submitted-date">Submission date (Cairo)
          <input key={values.submittedDate || ''} type="date" min="1000-01-01" max="9999-12-31" aria-label="Submission date in Cairo" defaultValue={values.submittedDate || ''} onChange={dateChanged} onBlur={dateChanged} />
        </label>

        <div className="toolbar-filter-actions">
          <button className="primary" type="submit" disabled={loading}>
            <Search size={16} /> Apply filters
          </button>
          <button className="secondary" type="button" onClick={clear}>
            <RotateCcw size={15} /> Clear filters
          </button>
        </div>
      </form>

      {advisors.loading && <p className="grad-plan-filter-note" role="status">Loading advisor options...</p>}
      {advisors.error && (
        <p className="grad-plan-filter-error" role="alert">
          Advisor options could not be loaded.
          <button type="button" className="text-button" onClick={advisors.reload}>Retry</button>
        </p>
      )}
      {values.submittedDate && <p className="grad-plan-filter-note">Showing submissions on {formatDate(values.submittedDate)} in Africa/Cairo.</p>}
    </div>
  );
}
