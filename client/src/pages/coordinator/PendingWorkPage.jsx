import { queryWithMultiFilters, byName } from '../../utils/multiFilterQuery';
import TableDetailRow from '../../components/layout/TableDetailRow';
import { formatDateTime, statusTone } from '../../utils/presentation';
import PortalSelect from '../../components/common/PortalSelect';
import { Fragment, useEffect, useMemo, useState } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import client from '../../api/axiosClient';
import SearchAndFilterBar from '../../components/layout/SearchAndFilterBar';
import ToolbarSearch from '../../components/layout/ToolbarSearch';
import PortalState from '../../components/layout/PortalState';
import StatusBadge from '../../components/layout/StatusBadge';
import PageNumbers from '../../components/common/PageNumbers';

const initials = name => (name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map(word => word[0].toUpperCase()).join('');
// A blocking step of "None" is good news (green); any actual blocking step needs attention (amber).
const noBlockingStep = step => !step || /^(none|no blocking step|—|-)$/i.test(String(step).trim());

export default function PendingWorkPage() {
  const [query, setQuery] = useSearchParams();
  const [revision, setRevision] = useState(0);
  const [resource, setResource] = useState(null);
  const [searchText, setSearchText] = useState(() => new URLSearchParams(window.location.search).get('search') || '');
  const params = useMemo(() => ({ ...Object.fromEntries(query), ...Object.fromEntries(['studentType', 'advisorId', 'requestType'].map(key => [key, query.getAll(key)])) }), [query]);
  const page = Math.max(1, Number(query.get('page')) || 1);
  const key = `${query}:${revision}`;
  const data = resource?.data;
  const loading = resource?.key !== key;
  const error = !loading && resource?.error;
  useEffect(() => {
    const controller = new AbortController();
    queryWithMultiFilters((values, signal) => client.get('/workflow-dashboard', { params: values, signal }).then(response => response.data), { ...params, groupBy: params.groupBy || 'studentType', page, limit: 20 }, controller.signal, byName)
      .then(response => { if (!controller.signal.aborted) setResource({ key, data: response }); })
      .catch(failure => { if (!controller.signal.aborted) setResource({ key, error: failure.response?.data?.message || 'Unable to load pending work.' }); });
    return () => controller.abort();
  }, [params, page, key]);
  const search = params.search || '';
  const nonEmpty = values => Object.fromEntries(Object.entries(values).filter(([, value]) => Array.isArray(value) ? value.length : value));
  function applySearch(text) { setQuery(nonEmpty({ ...params, search: text, page: '' })); }
  const changeFilter = (key, value) => setQuery(nonEmpty({ ...params, [key]: value, page: '' }));
  function clearAll() { setSearchText(''); setQuery({}); }
  const groups = data?.groups.filter(group => data.items.some(student => student.groupKeys.includes(group.key))) || [];
  return <div className="advising-content pending-work-page filter-workspace">
    <div className="page-heading"><div><p className="eyebrow">COORDINATION</p><h1>Review queue</h1><p>Recorded workflows, blocking steps and requests for all students.</p></div></div>
    <div className="pending-filters">
      <SearchAndFilterBar onClear={clearAll} filterCount={['studentType','advisorId','requestType'].filter(key => Array.isArray(params[key]) ? params[key].length : params[key]).length}
        search={<ToolbarSearch value={searchText} onChange={setSearchText} onSearch={applySearch} active={Boolean(search)} loading={loading}
          label="Search students" placeholder="Search students by name, ID or email" />}>
        <div className="toolbar-filter-panel">
          <div className="toolbar-filter-form">
            <label>Group by<PortalSelect label="Group by" name="groupBy" value={params.groupBy || 'studentType'} onChange={event => changeFilter('groupBy', event.target.value)}><option value="studentType">Student type</option><option value="requestType">Request type</option><option value="advisor">Advisor</option></PortalSelect></label>
            <label>Student type<PortalSelect label="Student type" name="studentType" value={params.studentType} onChange={event => changeFilter('studentType', event.target.value)}><option value="">All student types</option><option>Normal Student</option><option>Advising Student</option></PortalSelect></label>
            <label>Advisor<PortalSelect label="Advisor" name="advisorId" value={params.advisorId} onChange={event => changeFilter('advisorId', event.target.value)}><option value="">All advisors</option><option value="unassigned">Unassigned</option>{data?.advisors.map(advisor => <option key={advisor.id} value={advisor.id}>{advisor.fullName}</option>)}</PortalSelect></label>
            <label>Request type<PortalSelect label="Request type" name="requestType" value={params.requestType} onChange={event => changeFilter('requestType', event.target.value)}><option value="">All request types</option><option>None</option>{data?.requestTypes.map(type => <option key={type}>{type}</option>)}</PortalSelect></label>
            <div className="toolbar-filter-actions"><button type="button" className="secondary" onClick={clearAll}>Clear filters</button></div>
          </div>
        </div>
      </SearchAndFilterBar>
    </div>
    {loading ? <PortalState tone="loading" title="Loading pending work" /> : error ? <PortalState tone="error" title="Queue could not be loaded" description={error} actionLabel="Try again" onAction={() => setRevision(value => value + 1)} /> : <>
      <p className="workspace-result-summary">{data?.term?.name || 'No current term'} · {data?.total || 0} matching students</p>
      {!data?.items.length ? <PortalState tone="filtered" title="No students match" description="Adjust the search or advanced filters to see other workflows." /> : <div className="table-scroll"><table className="pending-work-table"><thead><tr><th>Student</th><th>Advisor</th><th>Workflow</th><th>Blocking step</th><th>Requests / action</th><th>Updated</th></tr></thead><tbody>
        {groups.map(group => <Fragment key={group.key}><tr className="workspace-group-heading"><th colSpan={6}>{group.label} <small>{group.count} matching · {data.items.filter(student => student.groupKeys.includes(group.key)).length} on this page</small></th></tr>
          {data.items.filter(student => student.groupKeys.includes(group.key)).map(student => <TableDetailRow key={student.id}>
            <td data-label="Student"><Link data-row-detail-action className="student-link" state={{returnTo:`/coordinator/pending-work?${query}`}} to={`/coordinator/students/${student.id}`}><span className="student-link-avatar" aria-hidden="true">{initials(student.fullName)}</span><span>{student.fullName}</span><ArrowUpRight className="student-link-arrow" size={14} aria-hidden="true" /></Link><small>{student.studentId} · {student.studentType}</small></td><td data-label="Advisor">{student.advisor?.fullName || 'Unassigned'}</td>
            <td data-label="Workflow"><strong>{student.workflowStatus}</strong></td><td data-label="Blocking step"><StatusBadge tone={noBlockingStep(student.blockingStep) ? 'success' : 'warning'}>{noBlockingStep(student.blockingStep) ? 'None' : student.blockingStep}</StatusBadge></td><td data-label="Requests / action">{student.requests.length
              ? <details className="portal-row-options requests-menu"><summary aria-label={`${student.requests.length} ${student.requests.length === 1 ? 'request' : 'requests'} for ${student.fullName}`}><span className="requests-menu-label">Requests<span className="requests-count">{student.requests.length}</span></span></summary>
                <div>{student.requests.map(request => <div key={request.id} className="pending-request">{request.link ? <Link to={request.link}>{request.type}</Link> : <span>{request.type}</span>}<StatusBadge tone={request.awaitingAction ? 'warning' : statusTone(request.status)}>{request.status}{request.awaitingAction ? ' · Awaiting action' : ''}</StatusBadge></div>)}</div></details>
              : <span className="requests-menu requests-menu-empty" aria-label={`No requests for ${student.fullName}`}><span className="requests-menu-label">Requests<span className="requests-count">0</span></span></span>}</td>
            <td data-label="Updated">{student.lastUpdate ? formatDateTime(student.lastUpdate) : '—'}</td>
          </TableDetailRow>)}
        </Fragment>)}
      </tbody></table></div>}
      {data && <PageNumbers page={page} total={data.total || 0} limit={20} noun="students" disabled={loading} onPage={next => setQuery({ ...params, page: next })} />}
    </>}
  </div>;
}
