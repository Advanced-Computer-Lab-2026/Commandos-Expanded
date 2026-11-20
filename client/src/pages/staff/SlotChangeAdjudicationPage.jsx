import RefreshButton from '../../components/layout/RefreshButton';
import { useCallback, useEffect, useState } from 'react';
import PortalState from '../../components/layout/PortalState';
import SearchAndFilterBar from '../../components/layout/SearchAndFilterBar';

import { getSlotChangeFilterOptions, listSlotChangeRequests } from '../../api/slotChangeAdjudicationApi';
import { errorMessage } from '../../api/errorMessage';
import { useAuth } from '../../context/authSession';
import ToolbarSearch from '../../components/layout/ToolbarSearch';
import PageNumbers from '../../components/common/PageNumbers';
import SlotChangeFilterPanel from '../../components/staff/SlotChangeFilterPanel';
import SlotChangeTable from '../../components/staff/SlotChangeTable';
import SlotChangeDetailDrawer from '../../components/staff/SlotChangeDetailDrawer';
import '../../components/staff/slotChange.css';

const PAGE_SIZE = 10;
const emptyFilters = { status: [], advisorId: [], courseId: [], submittedFrom: '', submittedTo: '' };
const noOptions = { statuses: [], courses: [], advisors: [] };

/* Reqs 43-46 (and 47-48 from the details drawer): Advisors review their students' requests, Coordinators review all. */
export default function SlotChangeAdjudicationPage() {
  const { user } = useAuth();
  const isCoordinator = user.role === 'Coordinator';
  const [search, setSearch] = useState('');
  const [searchText, setSearchText] = useState('');
  const [filters, setFilters] = useState(emptyFilters);
  const [page, setPage] = useState(1);
  const [reloadKey, setReloadKey] = useState(0);
  const [list, setList] = useState({ loading: true, data: null, error: '' });
  const [options, setOptions] = useState(noOptions);
  const [selectedId, setSelectedId] = useState(null);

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
  const closeDrawer = useCallback(() => setSelectedId(null), []);

  const data = list.data;
  return <div className="sc-page">
    <div className="page-heading">
      <div>
        <p className="eyebrow">{isCoordinator ? 'COORDINATOR WORKSPACE' : 'ADVISOR WORKSPACE'}</p>
        <h1>Slot-change requests</h1>
        <p>{isCoordinator ? 'Review slot-change requests from every advising student.' : 'Review slot-change requests from the students assigned to you.'}</p>
      </div>
      <RefreshButton label="Refresh" onClick={reload} disabled={list.loading} />
    </div>

    <div className="sc-results">
      <SearchAndFilterBar filters={[
        { key: 'status', label: 'Status', value: filters.status, options: options.statuses.map(value => ({ value, label: value })) },
        ...(isCoordinator ? [{ key: 'advisorId', label: 'Advisor', value: filters.advisorId, options: [{ value: 'unassigned', label: 'No advisor assigned' }, ...options.advisors.map(item => ({ value: item.id, label: item.fullName }))] }] : []),
        { key: 'courseId', label: 'Course', value: filters.courseId, options: options.courses.map(item => ({ value: item.id, label: item.code })) },
      ]} onFilterChange={(key, value) => changeFilters({ ...filters, [key]: value })} search={<ToolbarSearch value={searchText} onChange={setSearchText} onSearch={changeSearch} active={Boolean(search)}
        label="Search slot-change requests" placeholder="Student ID, name or course code" />} filterCount={Object.values(filters).filter(value => value.length > 0).length}>
        <SlotChangeFilterPanel key={JSON.stringify(filters)} filters={filters} options={options} showAdvisorFilter={isCoordinator}
          onChange={changeFilters} onClear={() => { setSearchText(''); changeSearch(''); changeFilters(emptyFilters); }} />
      </SearchAndFilterBar>
      {list.loading && <PortalState tone="loading" title="Loading slot-change requests" description="Retrieving requests for your workspace." />}
      {list.error && <PortalState tone="error" title="Requests couldn’t be loaded" description={list.error} actionLabel="Try again" onAction={reload} />}
      {data && !list.error && !list.loading && <section id="slot-change-results" className="data-card" aria-label="Request results">
        {data.items.length
          ? <SlotChangeTable items={data.items} selectedId={selectedId} onSelect={setSelectedId} />
          : <PortalState tone={search || Object.values(filters).some(value => value.length > 0) ? 'filtered' : 'empty'} title={search || Object.values(filters).some(value => value.length > 0) ? 'No matching slot-change requests' : 'No slot-change requests yet'} description={search || Object.values(filters).some(value => value.length > 0) ? 'Try a different student ID, name or course code, or adjust the filters.' : 'Requests will appear here when an advising student asks to change an assigned slot.'} />}
      </section>}
      {data && data.total > PAGE_SIZE && <PageNumbers page={data.page} total={data.total} limit={data.limit} noun="requests" disabled={list.loading} onPage={changePage} />}
    </div>

    {selectedId && <SlotChangeDetailDrawer requestId={selectedId} onClose={closeDrawer} onChanged={reload} />}
  </div>;
}
