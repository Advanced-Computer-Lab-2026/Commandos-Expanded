import { useLocation, useNavigate } from 'react-router-dom';
import { useCallback, useEffect, useState } from 'react';
import PortalState from '../../components/layout/PortalState';
import FilterToolbar from '../../components/layout/FilterToolbar';

import { getSlotChangeFilterOptions, listSlotChangeRequests } from '../../api/slotChangeAdjudicationApi';
import { errorMessage } from '../../api/errorMessage';
import { useAuth } from '../../context/authSession';
import ToolbarSearch from '../../components/layout/ToolbarSearch';
import PortalSelect from '../../components/common/PortalSelect';
import '../../components/layout/requestFilterToolbar.css';
import PageNumbers from '../../components/common/PageNumbers';
import SlotChangeFilterPanel from '../../components/staff/SlotChangeFilterPanel';
import SlotChangeTable from '../../components/staff/SlotChangeTable';
import '../../components/staff/slotChange.css';

const PAGE_SIZE = 10;
const emptyFilters = { status: '', advisorId: '', courseId: '', submittedFrom: '', submittedTo: '' };
const noOptions = { statuses: [], courses: [], advisors: [] };

/* Reqs 43-46 (and 47-48 from the details drawer): Advisors review their students' requests, Coordinators review all. */
export default function SlotChangeAdjudicationPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const restored = location.state?.slotChangeQueue;
  const isCoordinator = user.role === 'Coordinator';
  const [search, setSearch] = useState(restored?.search || '');
  const [filters, setFilters] = useState(restored?.filters || emptyFilters);
  const [page, setPage] = useState(restored?.page || 1);
  const [reloadKey, setReloadKey] = useState(0);
  const [list, setList] = useState({ loading: true, data: null, error: '' });
  const [options, setOptions] = useState(noOptions);

  useEffect(() => {
    const controller = new AbortController();
    getSlotChangeFilterOptions(controller.signal)
      .then(data => { if (!controller.signal.aborted) setOptions(data); })
      .catch(() => {}); // the list still works without filter choices
    return () => controller.abort();
  }, [reloadKey]);

  useEffect(() => {
    const controller = new AbortController();
    const params = Object.fromEntries(Object.entries({ search, ...filters, page, limit: PAGE_SIZE }).filter(([, value]) => value !== ''));
    listSlotChangeRequests(params, controller.signal)
      .then(data => {
        if (controller.signal.aborted) return;
        const lastPage = Math.max(1, Math.ceil(data.total / data.limit));
        if (data.page > lastPage) { setPage(lastPage); return; }
        setList({ loading: false, data, error: '' });
      })
      .catch(error => {
        if (!controller.signal.aborted) setList({ loading: false, data: null, error: errorMessage(error, 'Could not load slot-change requests.') });
      });
    return () => controller.abort();
  }, [search, filters, page, reloadKey]);

  const startLoading = () => setList(previous => ({ ...previous, loading: true, error: '' }));
  const changeSearch = useCallback(value => { startLoading(); setSearch(value); setPage(1); }, []);
  const changeFilters = value => { startLoading(); setFilters(value); setPage(1); };
  const changePage = next => { startLoading(); setPage(next); };
  const reload = () => { startLoading(); setReloadKey(value => value + 1); };
  const openRequest = id => {
    if (!id) {
      setList(previous => ({ ...previous, loading:false, error:'This request is missing its identifier. Reload the requests and try again.' }));
      return;
    }
    const state = { ...location.state, slotChangeQueue: { search, filters, page } };
    navigate({ pathname: location.pathname, search: location.search }, { replace: true, state });
    const basePath = isCoordinator ? '/coordinator/slot-changes' : '/advisor/slot-changes';
    navigate(`${basePath}/${encodeURIComponent(String(id))}`, { state: { queueState: state } });
  };

  const data = list.data;
  return <div className="sc-page">
    <div className="page-heading">
      <div>
        <p className="eyebrow">{isCoordinator ? 'COORDINATOR WORKSPACE' : 'ADVISOR WORKSPACE'}</p>
        <h1>Slot-change requests</h1>
        <p>{isCoordinator ? 'Review slot-change requests from every advising student.' : 'Review slot-change requests from the students assigned to you.'}</p>
      </div>
    </div>

    <div className="sc-results slot-change-filter-layout">
      <FilterToolbar search={<ToolbarSearch hideActions value={search} onChange={changeSearch} onSearch={changeSearch}
        label="Search slot-change requests" placeholder="Student ID, name or course code" />}
        inlineFilters={<>
          <label>Status<PortalSelect label="Status" value={filters.status} onChange={event => changeFilters({ ...filters, status: event.target.value })}>
            <option value="">All statuses</option>{options.statuses.map(status => <option key={status} value={status}>{status}</option>)}
          </PortalSelect></label>
          <label>Advisor<PortalSelect label="Advisor" value={filters.advisorId} onChange={event => changeFilters({ ...filters, advisorId: event.target.value })}>
            <option value="">All advisors</option>{isCoordinator && <option value="unassigned">No advisor assigned</option>}{options.advisors.map(advisor => <option key={advisor.id} value={advisor.id}>{advisor.fullName}</option>)}
          </PortalSelect></label>
          <label>Course<PortalSelect label="Course" value={filters.courseId} onChange={event => changeFilters({ ...filters, courseId: event.target.value })}>
            <option value="">All courses</option>{options.courses.map(course => <option key={course.id} value={course.id}>{course.code} – {course.name}</option>)}
          </PortalSelect></label>
        </>} filterCount={[filters.submittedFrom, filters.submittedTo].filter(Boolean).length}>
        <SlotChangeFilterPanel filters={filters} onChange={changeFilters} />
      </FilterToolbar>
      {list.loading && <PortalState tone="loading" title="Loading slot-change requests" description="Retrieving requests for your workspace." />}
      {list.error && <PortalState tone="error" title="Requests couldn’t be loaded" description={list.error} actionLabel="Try again" onAction={reload} />}
      {data && !list.error && !list.loading && <section id="slot-change-results" className="data-card" aria-label="Request results">
        {data.items.length
          ? <SlotChangeTable clickable items={data.items} onSelect={openRequest} />
          : <PortalState tone={search || Object.values(filters).some(Boolean) ? 'filtered' : 'empty'} title={search || Object.values(filters).some(Boolean) ? 'No matching slot-change requests' : 'No slot-change requests yet'} description={search || Object.values(filters).some(Boolean) ? 'Try a different student ID, name or course code, or adjust the filters.' : 'Requests will appear here when an advising student asks to change an assigned slot.'} />}
      </section>}
      {data && !list.error && !list.loading && <PageNumbers page={data.page} total={data.total} limit={data.limit} noun="requests" disabled={list.loading} onPage={changePage} />}
    </div>

  </div>;
}
