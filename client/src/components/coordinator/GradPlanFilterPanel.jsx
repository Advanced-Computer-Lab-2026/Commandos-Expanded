import MultiFilterSelect from '../common/MultiFilterSelect';
import { useResource } from '../admin/adminHooks';
import { getGraduationPlanAdvisors } from '../../api/gradPlanGovernanceApi';
import { formatDate } from '../../utils/presentation';

const loadAdvisors = (_query, signal) => getGraduationPlanAdvisors(signal);

export default function GradPlanFilterPanel({ filters, onApply }) {
  const advisors = useResource(loadAdvisors);
  const values = { status: filters.status || [], advisorId: filters.advisorId || [], submittedDate: filters.submittedDate || '' };
  const update = (key, value) => {
    const next = { ...values, [key]: value };
    onApply({ ...(next.status.length ? { status: next.status } : {}), ...(next.advisorId.length ? { advisorId: next.advisorId } : {}), ...(next.submittedDate ? { submittedDate: next.submittedDate } : {}) });
  };

  function dateChanged(event) {
    const input = event.currentTarget;
    if (!input.validity.valid || input.validity.badInput) return;
    if (input.value && !/^[1-9]\d{3}-\d{2}-\d{2}$/.test(input.value)) return;
    update('submittedDate', input.value);
  }
  return (
    <div className="toolbar-filter-panel" role="group" aria-label="Filter submitted graduation plans">
      <div className="toolbar-filter-form">
        <MultiFilterSelect label="Status" value={values.status} options={['Submitted', 'Accepted', 'Rejected'].map(value => ({ value, label: value }))} onChange={value => update('status', value)} />
        <MultiFilterSelect label="Advisor" value={values.advisorId} options={(advisors.data?.advisors || []).map(advisor => ({ value: advisor._id, label: advisor.fullName }))} onChange={value => update('advisorId', value)} />
        <label className="graduation-plan-submitted-date">Submission date (Cairo)
          <input type="date" min="1000-01-01" max="9999-12-31" aria-label="Submission date in Cairo" value={values.submittedDate || ''} onChange={dateChanged} onBlur={dateChanged} />
        </label>

      </div>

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
