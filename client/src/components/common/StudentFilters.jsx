import PortalSelect from './PortalSelect';
import { useEffect, useState } from 'react';
import { listAdvisors } from '../../api/advisorManagementApi';
import client from '../../api/axiosClient';

const advisingStatuses = ['Not Started', 'Draft', 'Ready for Student Review', 'Change Request Pending', 'Pending Approval', 'Awaiting Payment Choice', 'Deferred to Next Installment', 'Ready to Process', 'Processed', 'Reopened'];

export default function StudentFilters({ filters, setFilters, showAdvisorFilter = true, showSemesterFilter = true, showPendingRequestFilter = false, showMyStudents = true }) {
  const [requestTypes, setRequestTypes] = useState([]);
  const [requestError, setRequestError] = useState('');
  useEffect(() => {
    if (!showPendingRequestFilter) return;
    let active = true;
    const reload = () => client.get('/advisor-students/request-types').then(response => {
      if (active) { setRequestTypes(response.data.items); setRequestError(''); }
    }).catch(() => { if (active) setRequestError('Unable to load request types. Reopen the filter to retry.'); });
    reload();
    window.addEventListener('focus', reload);
    window.addEventListener('request-filter-open', reload);
    return () => { active = false; window.removeEventListener('focus', reload); window.removeEventListener('request-filter-open', reload); };
  }, [showPendingRequestFilter]);
  const [advisors, setAdvisors] = useState([]);
  const [advisorError, setAdvisorError] = useState('');
  useEffect(() => {
    if (!showAdvisorFilter) return;
    let active = true;
    const reload = () => listAdvisors().then(result => {
      if (active) { setAdvisors(result.filter(advisor => advisor.role === 'Advisor')); setAdvisorError(''); }
    }).catch(() => { if (active) setAdvisorError('Unable to load advisor names. Reopen this filter to retry.'); });
    reload();
    window.addEventListener('focus', reload);
    window.addEventListener('advisor-filter-open', reload);
    return () => { active = false; window.removeEventListener('focus', reload); window.removeEventListener('advisor-filter-open', reload); };
  }, [showAdvisorFilter]);
  const updateFilter = (key, value) => {
    setFilters((prev) => ({ ...prev, [key]: value }));
  };

  return (
    <div className="student-roster-filter-fields">
      {showAdvisorFilter && (
        <div className="filter-group">
          <label style={{ fontSize: '12px', fontWeight: 600, color: '#64748b', display: 'block', marginBottom: '4px' }}>ADVISOR</label>
          <PortalSelect aria-label="Advisor name" onFocus={() => window.dispatchEvent(new Event('advisor-filter-open'))} value={filters.advisorId} onChange={(e) => updateFilter('advisorId', e.target.value)} style={{ width: '100%', padding: '6px', borderRadius: '4px', border: '1px solid #cbd5e1' }}>
            <option value="all">All Advisors</option>
            {showMyStudents && <option value="me">My assigned students</option>}
            {advisors.map(advisor => <option key={advisor.id} value={advisor.id}>{advisor.fullName}</option>)}
          </PortalSelect>
          {advisorError && <p role="alert" className="form-error">{advisorError}</p>}
        </div>
      )}

      <div className="filter-group">
        <label style={{ fontSize: '12px', fontWeight: 600, color: '#64748b', display: 'block', marginBottom: '4px' }}>MAJOR</label>
        <PortalSelect aria-label="Major" value={filters.major} onChange={(e) => updateFilter('major', e.target.value)} style={{ width: '100%', padding: '6px', borderRadius: '4px', border: '1px solid #cbd5e1' }}>
          <option value="">All Majors</option>
          <option value="CS">Computer Science</option>
          <option value="DMET">Digital Media Engineering</option>
        </PortalSelect>
      </div>

      {!showPendingRequestFilter && <div className="filter-group">
        <label style={{ fontSize: '12px', fontWeight: 600, color: '#64748b', display: 'block', marginBottom: '4px' }}>STANDING</label>
        <PortalSelect value={filters.academicStanding} onChange={(e) => updateFilter('academicStanding', e.target.value)} style={{ width: '100%', padding: '6px', borderRadius: '4px', border: '1px solid #cbd5e1' }}>
          <option value="">All Standings</option>
          <option value="Good Academic Standing">Good Standing</option>
          <option value="Probation">Probation</option>
        </PortalSelect>
      </div>}
      {showPendingRequestFilter && <div className="filter-group">
        <label htmlFor="pending-request-type" style={{ fontSize: '12px', fontWeight: 600, color: '#64748b', display: 'block', marginBottom: '4px' }}>PENDING REQUEST TYPE</label>
        <PortalSelect label="PENDING REQUEST TYPE" id="pending-request-type" value={filters.pendingRequestType || ''} onFocus={() => window.dispatchEvent(new Event('request-filter-open'))} onChange={event => updateFilter('pendingRequestType', event.target.value)}>
          <option value="">All request types</option>
          {requestTypes.map(type => <option key={type.value} value={type.value}>{type.label}</option>)}
        </PortalSelect>
        {requestError && <p role="alert" className="form-error">{requestError}</p>}
      </div>}

      {showSemesterFilter && <div className="filter-group">
        <label style={{ fontSize: '12px', fontWeight: 600, color: '#64748b', display: 'block', marginBottom: '4px' }}>SEMESTER</label>
        <input
          type="number"
          min="1" max="10"
          value={filters.currentSemester}
          onChange={(e) => updateFilter('currentSemester', e.target.value)}
          style={{ width: '100%', padding: '6px', borderRadius: '4px', border: '1px solid #cbd5e1' }}
        />
      </div>}

      <div className="filter-group">
        <label style={{ fontSize: '12px', fontWeight: 600, color: '#64748b', display: 'block', marginBottom: '4px' }}>WORKFLOW STATUS</label>
        <PortalSelect aria-label="Workflow status" value={filters.workflowStatus || ''} onChange={(e) => updateFilter('workflowStatus', e.target.value)} style={{ width: '100%', padding: '6px', borderRadius: '4px', border: '1px solid #cbd5e1' }}>
          <option value="">All Statuses</option>
          {advisingStatuses.map(status => <option key={status} value={status}>{status}</option>)}
        </PortalSelect>
      </div>

      <div className="filter-group">
        <label style={{ fontSize: '12px', fontWeight: 600, color: '#64748b', display: 'block', marginBottom: '4px' }}>ADVISING REASON</label>
        <PortalSelect aria-label="Advising reason" value={filters.advisingReason || ''} onChange={(e) => updateFilter('advisingReason', e.target.value)} style={{ width: '100%', padding: '6px', borderRadius: '4px', border: '1px solid #cbd5e1' }}>
          <option value="">All Reasons</option>
          {['Probation', 'More than two failed courses in a season', 'Unattended courses', 'Undeclared CS or DMET major', 'Transfer from another major/university'].map(reason => <option key={reason} value={reason}>{reason}</option>)}
        </PortalSelect>
      </div>
    </div>
  );
}
