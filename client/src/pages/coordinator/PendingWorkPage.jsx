import { formatDateTime } from '../../utils/presentation';
import RefreshButton from '../../components/layout/RefreshButton';
import PortalSelect from '../../components/common/PortalSelect';
import { Fragment, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import client from '../../api/axiosClient';
import FilterDisclosure from '../../components/layout/FilterDisclosure';
import PortalState from '../../components/layout/PortalState';

export default function PendingWorkPage() {
  const [query, setQuery] = useSearchParams();
  const [revision, setRevision] = useState(0);
  const [resource, setResource] = useState(null);
  const params = useMemo(() => Object.fromEntries(query), [query]);
  const page = Math.max(1, Number(query.get('page')) || 1);
  const key = `${query}:${revision}`;
  const data = resource?.data;
  const loading = resource?.key !== key;
  const error = !loading && resource?.error;
  useEffect(() => {
    const controller = new AbortController();
    client.get('/workflow-dashboard', { params: { ...params, groupBy: params.groupBy || 'studentType', page, limit: 20 }, signal: controller.signal })
      .then(response => { if (!controller.signal.aborted) setResource({ key, data: response.data }); })
      .catch(failure => { if (!controller.signal.aborted) setResource({ key, error: failure.response?.data?.message || 'Unable to load pending work.' }); });
    return () => controller.abort();
  }, [params, page, key]);
  function apply(event) {
    event.preventDefault();
    setQuery(Object.fromEntries([...new FormData(event.currentTarget)].filter(([, value]) => value)));
  }
  const groups = data?.groups.filter(group => data.items.some(student => student.groupKeys.includes(group.key))) || [];
  return <div className="advising-content pending-work-page">
    <div className="page-heading"><div><p className="eyebrow">COORDINATION</p><h1>Review queue</h1><p>Recorded workflows, blocking steps and requests for all students.</p></div><RefreshButton label="Refresh" onClick={() => setRevision(value => value + 1)} /></div>
    <form key={query.toString()} className="workspace-controls" onSubmit={apply}>
      <label>Search students<input name="search" type="search" defaultValue={params.search || ''} maxLength={200} placeholder="Search by name, email or student ID" /></label>
      <label>Group by<PortalSelect label="Group by" name="groupBy" defaultValue={params.groupBy || 'studentType'}><option value="studentType">Student type</option><option value="requestType">Request type</option><option value="advisor">Advisor</option></PortalSelect></label>
      <button type="submit" className="secondary">Apply filters</button><button type="button" className="text-button" onClick={() => setQuery({})}>Clear filters</button>
      <FilterDisclosure label="Advanced filters" count={['studentType','advisorId','requestType'].filter(key => params[key]).length}>
        <div className="workspace-filter-grid"><label>Student type<PortalSelect label="Student type" name="studentType" defaultValue={params.studentType || ''}><option value="">All student types</option><option>Normal Student</option><option>Advising Student</option></PortalSelect></label>
          <label>Advisor<PortalSelect label="Advisor" name="advisorId" defaultValue={params.advisorId || ''}><option value="">All advisors</option><option value="unassigned">Unassigned</option>{data?.advisors.map(advisor => <option key={advisor.id} value={advisor.id}>{advisor.fullName}</option>)}</PortalSelect></label>
          <label>Request type<PortalSelect label="Request type" name="requestType" defaultValue={params.requestType || ''}><option value="">All request types</option><option>None</option>{data?.requestTypes.map(type => <option key={type}>{type}</option>)}</PortalSelect></label>
        </div>
      </FilterDisclosure>
    </form>
    {loading ? <PortalState tone="loading" title="Loading pending work" /> : error ? <PortalState tone="error" title="Queue could not be loaded" description={error} actionLabel="Try again" onAction={() => setRevision(value => value + 1)} /> : <>
      <p className="workspace-result-summary">{data?.term?.name || 'No current term'} · {data?.total || 0} matching students</p>
      {!data?.items.length ? <PortalState tone="filtered" title="No students match" description="Adjust the search or advanced filters to see other workflows." /> : <div className="table-scroll"><table className="pending-work-table"><thead><tr><th>Student</th><th>Advisor</th><th>Workflow</th><th>Blocking step</th><th>Requests / action</th><th>Updated</th></tr></thead><tbody>
        {groups.map(group => <Fragment key={group.key}><tr className="workspace-group-heading"><th colSpan={6}>{group.label} <small>{group.count} matching · {data.items.filter(student => student.groupKeys.includes(group.key)).length} on this page</small></th></tr>
          {data.items.filter(student => student.groupKeys.includes(group.key)).map(student => <tr key={student.id}>
            <td data-label="Student"><Link state={{returnTo:`/coordinator/pending-work?${query}`}} to={`/coordinator/students/${student.id}`}>{student.fullName}</Link><small>{student.studentId} · {student.studentType}</small></td><td data-label="Advisor">{student.advisor?.fullName || 'Unassigned'}</td>
            <td data-label="Workflow"><strong>{student.workflowStatus}</strong></td><td data-label="Blocking step">{student.blockingStep}</td><td data-label="Requests / action">{student.requests.length ? student.requests.map(request => <div key={request.id}>{request.link ? <Link to={request.link}>{request.type}</Link> : request.type}<small>{request.status}{request.awaitingAction ? ' · Awaiting action' : ''}</small></div>) : 'None'}</td>
            <td data-label="Updated">{student.lastUpdate ? formatDateTime(student.lastUpdate) : '—'}</td>
          </tr>)}
        </Fragment>)}
      </tbody></table></div>}
      <nav className="offering-pagination" aria-label="Queue pagination"><span>Page {page} of {Math.max(1,Math.ceil((data?.total || 0)/20))}</span><div><button disabled={page <= 1} onClick={() => setQuery({...params,page:page-1})}>Previous</button><button disabled={page*20 >= (data?.total || 0)} onClick={() => setQuery({...params,page:page+1})}>Next</button></div></nav>
    </>}
  </div>;
}
