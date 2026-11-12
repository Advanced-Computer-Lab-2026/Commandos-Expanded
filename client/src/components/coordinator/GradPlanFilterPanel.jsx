import PortalSelect from '../common/PortalSelect';
import { useState } from 'react';
import { RotateCcw, Search } from 'lucide-react';
import { useResource } from '../admin/adminHooks';
import { getGraduationPlanAdvisors } from '../../api/gradPlanGovernanceApi';

const loadAdvisors = (_query, signal) => getGraduationPlanAdvisors(signal);
const emptyFilters = { status: '', advisorId: '', from: '', to: '' };

export default function GradPlanFilterPanel({ filters, onApply, onClear, loading }) {
  const [values, setValues] = useState(filters);
  const advisorsResource = useResource(loadAdvisors);

  function update(key, value) {
    setValues((current) => ({ ...current, [key]: value }));
  }

  function apply(event) {
    event.preventDefault();
    onApply(Object.fromEntries(
      Object.entries(values).filter(([, value]) => value !== ''),
    ));
  }

  function clear() {
    setValues(emptyFilters);
    onClear();
  }

  return (
    <section className="data-card grad-plan-filter-card" aria-label="Filter submitted graduation plans">
      <form className="grad-plan-filter-form" onSubmit={apply}>
        <label>
          Status
          <PortalSelect label="Status" value={values.status} onChange={(event) => update('status', event.target.value)}>
            <option value="">All statuses</option>
            <option value="Submitted">Submitted</option>
            <option value="Accepted">Accepted</option>
            <option value="Rejected">Rejected</option>
          </PortalSelect>
        </label>

        <label>
          Advisor
          <PortalSelect label="Advisor"
            value={values.advisorId}
            onChange={(event) => update('advisorId', event.target.value)}
            disabled={advisorsResource.loading || Boolean(advisorsResource.error)}
          >
            <option value="">All advisors</option>
            {advisorsResource.data?.advisors.map((advisor) => (
              <option key={advisor._id} value={advisor._id}>{advisor.fullName}</option>
            ))}
          </PortalSelect>
        </label>

        <label>
          Submitted from
          <input type="date" value={values.from} onChange={(event) => update('from', event.target.value)} />
        </label>

        <label>
          Submitted to
          <input type="date" value={values.to} onChange={(event) => update('to', event.target.value)} />
        </label>

        <div className="grad-plan-filter-actions">
          <button className="primary" type="submit" disabled={loading}>
            <Search size={16} /> Apply filters
          </button>
          <button className="secondary" type="button" onClick={clear}>
            <RotateCcw size={15} /> Clear filters
          </button>
        </div>
      </form>

      {advisorsResource.loading && <p className="grad-plan-filter-note" role="status">Loading advisors…</p>}
      {advisorsResource.error && (
        <p className="grad-plan-filter-error" role="alert">
          {advisorsResource.error}
          <button type="button" className="text-button" onClick={advisorsResource.reload}>Retry advisor list</button>
        </p>
      )}
    </section>
  );
}
