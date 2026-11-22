import MultiFilterSelect from './MultiFilterSelect';
import { useEffect, useState } from 'react';
import { listAdvisors } from '../../api/advisorManagementApi';
import client from '../../api/axiosClient';

const advisingStatuses = ['Not Started', 'Draft', 'Ready for Student Review', 'Change Request Pending', 'Pending Approval', 'Awaiting Payment Choice', 'Deferred to Next Installment', 'Ready to Process', 'Processed', 'Reopened'];

export default function StudentFilters({ filters, setFilters, showAdvisorFilter = true, showSemesterFilter = true, showPendingRequestFilter = false, showMyStudents = true, showAdditionalFilters = true, showBaseFilters = true, showWorkflowFilter = true, showAdvisingReasonFilter = true }) {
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
  const updateFilter = (key, value) => setFilters(previous => ({ ...previous, [key]: value }));
  const choices = values => values.map(value => ({ value, label: value }));
  const selected = key => Array.isArray(filters[key]) ? filters[key] : filters[key] && filters[key] !== 'all' ? [filters[key]] : [];
  return <div className="student-roster-filter-fields">
    {showAdvisorFilter && <div className="filter-group">
      <MultiFilterSelect label="Advisor" value={selected('advisorId')} onChange={value => updateFilter('advisorId', value)}
        onOpen={() => window.dispatchEvent(new Event('advisor-filter-open'))}
        options={[...(showMyStudents ? [{ value: 'me', label: 'My assigned students' }] : []), ...advisors.map(advisor => ({ value: advisor.id, label: advisor.fullName }))]} />
      {advisorError && <p role="alert" className="form-error">{advisorError}</p>}
    </div>}
    {showBaseFilters && <div className="filter-group"><MultiFilterSelect label="Major" value={selected('major')} onChange={value => updateFilter('major', value)}
      options={[{ value: 'CS', label: 'Computer Science' }, { value: 'DMET', label: 'Digital Media Engineering' }]} /></div>}
    {showBaseFilters && !showPendingRequestFilter && <div className="filter-group"><MultiFilterSelect label="Standing" value={selected('academicStanding')}
      onChange={value => updateFilter('academicStanding', value)} options={choices(['Good Academic Standing', 'Probation'])} /></div>}
    {showBaseFilters && showPendingRequestFilter && <div className="filter-group">
      <MultiFilterSelect label="Pending request type" value={selected('pendingRequestType')} options={requestTypes} onChange={value => updateFilter('pendingRequestType', value)} onOpen={() => window.dispatchEvent(new Event('request-filter-open'))} />
      {requestError && <p role="alert" className="form-error">{requestError}</p>}
    </div>}
    {showBaseFilters && showSemesterFilter && <div className="filter-group"><MultiFilterSelect label="Semester" value={selected('currentSemester')}
      onChange={value => updateFilter('currentSemester', value)} options={choices(Array.from({ length: 10 }, (_, index) => String(index + 1)))} /></div>}
    {showAdditionalFilters && <>
      {showWorkflowFilter && <div className="filter-group"><MultiFilterSelect label="Workflow status" value={selected('workflowStatus')} options={choices(advisingStatuses)} onChange={value => updateFilter('workflowStatus', value)} /></div>}
      {showAdvisingReasonFilter && <div className="filter-group"><MultiFilterSelect label="Advising reason" value={selected('advisingReason')}
        options={choices(['Probation', 'More than two failed courses in a season', 'Unattended courses', 'Undeclared CS or DMET major', 'Transfer from another major/university'])}
        onChange={value => updateFilter('advisingReason', value)} /></div>}
    </>}
  </div>;
}
