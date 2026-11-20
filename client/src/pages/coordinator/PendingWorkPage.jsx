import ClickableRow from '../../components/layout/ClickableRow';
import { multiQuery } from '../../utils/multiQuery';
import { formatDateTime, statusTone } from '../../utils/presentation';
import RefreshButton from '../../components/layout/RefreshButton';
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
    multiQuery(values => client.get('/workflow-dashboard', { params: values, signal: controller.signal }).then(response => response.data), { ...params, groupBy: params.groupBy || 'studentType', page, limit: 20 }, { studentType: item => item.studentType, advisorId: item => item.advisor?.id || 'unassigned', requestType: item => [...item.requests.map(request => request.type), ...(!item.pendingRequestTypes.length ? ['None'] : [])] })
      .then(data => { if (!controller.signal.aborted) setResource({ key, data }); })
      .catch(failure => { if (!controller.signal.aborted) setResource({ key, error: failure.response?.data?.message || 'Unable to load pending work.' }); });
    return () => controller.abort();
  }, [params, page, key]);
  const search = params.search || '';
  function updateQuery(values) {
    setQuery(previous => { const next = new URLSearchParams(previous); for (const [key, value] of Object.entries(values)) { next.delete(key); if (Array.isArray(value)) value.forEach(item => next.append(key, item)); else if (value) next.set(key, String(value)); } return next; });
  }
  function applySearch(text) { updateQuery({ search: text, page: '' }); }
  function clearAll() { setSearchText(''); setQuery({}); }
  const groups = data?.groups.filter(group => data.items.some(student => student.groupKeys.includes(group.key))) || [];
  return <div className="advising-content pending-work-page">
    <div className="page-heading"><div><p className="eyebrow">COORDINATION</p><h1>Review queue</h1><p>Recorded workflows, blocking steps and requests for all students.</p></div><RefreshButton label="Refresh" onClick={() => setRevision(value => value + 1)} /></div>
    <div className="pending-filters">
      <SearchAndFilterBar filters={[
        { key: 'studentType', label: 'Student type', value: params.studentType, options: ['Normal Student', 'Advising Student'].map(value => ({ value, label: value })) },
        { key: 'advisorId', label: 'Advisor', value: params.advisorId, options: [{ value: 'unassigned', label: 'Unassigned' }, ...(data?.advisors || []).map(item => ({ value: item.id, label: item.fullName }))] },
        { key: 'requestType', label: 'Request type', value: params.requestType, options: ['None', ...(data?.requestTypes || [])].map(value => ({ value, label: value })) },
      ]} onFilterChange={(key, value) => updateQuery({ [key]: value, page: '' })} onClearFilters={clearAll}
        search={<ToolbarSearch value={searchText} onChange={setSearchText} onSearch={applySearch} active={Boolean(search)} loading={loading} label="Search students" placeholder="Name, student ID or email" />} />
      <nav className="workspace-grouping" aria-label="Group students by">{[['studentType', 'Student type'], ['requestType', 'Request type'], ['advisor', 'Advisor']].map(([value, label]) => <button key={value} type="button" className="secondary" aria-pressed={(params.groupBy || 'studentType') === value} onClick={() => updateQuery({ groupBy: value, page: '' })}>{label}</button>)}</nav>
    </div>
    {loading ? <PortalState tone="loading" title="Loading pending work" /> : error ? <PortalState tone="error" title="Queue could not be loaded" description={error} actionLabel="Try again" onAction={() => setRevision(value => value + 1)} /> : <>
      <p className="workspace-result-summary">{data?.term?.name || 'No current term'} · {data?.total || 0} matching students</p>
      {!data?.items.length ? <PortalState tone="filtered" title="No students match" description="Adjust the search or advanced filters to see other workflows." /> : <div className="table-scroll"><table className="pending-work-table"><thead><tr><th>Student</th><th>Advisor</th><th>Workflow</th><th>Blocking step</th><th>Requests / action</th><th>Updated</th></tr></thead><tbody>
        {groups.map(group => <Fragment key={group.key}><tr className="workspace-group-heading"><th colSpan={6}>{group.label} <small>{group.count} matching · {data.items.filter(student => student.groupKeys.includes(group.key)).length} on this page</small></th></tr>
          {data.items.filter(student => student.groupKeys.includes(group.key)).map(student => <ClickableRow key={student.id} to={`/coordinator/students/${student.id}`} state={{ returnTo: `/coordinator/pending-work?${query}` }} label={`Open student ${student.fullName}`}>
            <td data-label="Student"><Link className="student-link" state={{returnTo:`/coordinator/pending-work?${query}`}} to={`/coordinator/students/${student.id}`}><span className="student-link-avatar" aria-hidden="true">{initials(student.fullName)}</span><span>{student.fullName}</span><ArrowUpRight className="student-link-arrow" size={14} aria-hidden="true" /></Link><small>{student.studentId} · {student.studentType}</small></td><td data-label="Advisor">{student.advisor?.fullName || 'Unassigned'}</td>
            <td data-label="Workflow"><strong>{student.workflowStatus}</strong></td><td data-label="Blocking step"><StatusBadge tone={noBlockingStep(student.blockingStep) ? 'success' : 'blocking'}>{noBlockingStep(student.blockingStep) ? 'None' : student.blockingStep}</StatusBadge></td><td data-label="Requests / action">{student.requests.length
              ? <details className="portal-row-options requests-menu"><summary aria-label={`${student.requests.length} ${student.requests.length === 1 ? 'request' : 'requests'} for ${student.fullName}`}><span className="requests-menu-label">Requests<span className="requests-count">{student.requests.length}</span></span></summary>
                <div>{student.requests.map(request => <div key={request.id} className="pending-request">{request.link ? <Link to={request.link}>{request.type}</Link> : <span>{request.type}</span>}<StatusBadge tone={request.awaitingAction ? 'warning' : statusTone(request.status)}>{request.status}{request.awaitingAction ? ' · Awaiting action' : ''}</StatusBadge></div>)}</div></details>
              : <span className="requests-menu requests-menu-empty" aria-label={`No requests for ${student.fullName}`}><span className="requests-menu-label">Requests<span className="requests-count">0</span></span></span>}</td>
            <td data-label="Updated">{student.lastUpdate ? formatDateTime(student.lastUpdate) : '—'}</td>
          </ClickableRow>)}
        </Fragment>)}
      </tbody></table></div>}
      {data && <PageNumbers page={page} total={data.total || 0} limit={20} noun="students" disabled={loading} onPage={next => updateQuery({ page: next })} />}
    </>}
  </div>;
}
