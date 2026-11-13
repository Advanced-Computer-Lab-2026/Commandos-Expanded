import RefreshButton from '../../components/layout/RefreshButton';
import { useCallback, useEffect, useState } from 'react';
import PortalState from '../../components/layout/PortalState';
import FilterDisclosure from '../../components/layout/FilterDisclosure';

import { getSlotChangeFilterOptions, listSlotChangeRequests } from '../../api/slotChangeAdjudicationApi';
import { errorMessage } from '../../api/errorMessage';
import { useAuth } from '../../context/authSession';
import SlotChangeSearchBar from '../../components/staff/SlotChangeSearchBar';
import SlotChangeFilterPanel from '../../components/staff/SlotChangeFilterPanel';
import SlotChangeTable from '../../components/staff/SlotChangeTable';
import SlotChangeDetailDrawer from '../../components/staff/SlotChangeDetailDrawer';
import '../../components/staff/slotChange.css';

const PAGE_SIZE = 10;
const emptyFilters = { status: '', advisorId: '', courseId: '', submittedFrom: '', submittedTo: '' };
const noOptions = { statuses: [], courses: [], advisors: [] };

/* Reqs 43-46 (and 47-48 from the details drawer): Advisors review their students' requests, Coordinators review all. */
export default function SlotChangeAdjudicationPage() {
  const { user } = useAuth();
  const isCoordinator = user.role === 'Coordinator';
  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState(emptyFilters);
  const [page, setPage] = useState(1);
  const [reloadKey, setReloadKey] = useState(0);
  const [list, setList] = useState({ loading: true, data: null, error: '' });
  const [optionsState, setOptionsState] = useState({ data: noOptions, loading: true, error: '' });
  const [optionsRevision, setOptionsRevision] = useState(0);
  const [selectedId, setSelectedId] = useState(null);

  useEffect(() => {
    const controller = new AbortController();
    getSlotChangeFilterOptions(controller.signal)
      .then(data => { if (!controller.signal.aborted) setOptionsState({ data, loading: false, error: '' }); })
      .catch(error => { if (!controller.signal.aborted) setOptionsState(previous => ({ ...previous, loading: false, error: errorMessage(error, 'Filter options could not be loaded. The request list is still available.') })); });
    return () => controller.abort();
  }, [reloadKey, optionsRevision]);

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
  const reload = () => { startLoading(); setOptionsState(previous => ({ ...previous, loading: true, error: '' })); setReloadKey(value => value + 1); };
  const retryOptions = () => { setOptionsState(previous => ({ ...previous, loading: true, error: '' })); setOptionsRevision(value => value + 1); };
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
      <SlotChangeSearchBar value={search} onChange={changeSearch} />
      <FilterDisclosure count={Object.values(filters).filter(Boolean).length}><SlotChangeFilterPanel filters={filters} options={optionsState.data} optionsDisabled={optionsState.loading || Boolean(optionsState.error)} optionsDescribedBy={optionsState.loading || optionsState.error ? 'slot-change-filter-status' : undefined} showAdvisorFilter={isCoordinator}
        onChange={changeFilters} onClear={() => changeFilters(emptyFilters)} /></FilterDisclosure>
      <div id="slot-change-filter-status">
        {optionsState.loading && <p role="status">Loading filter options…</p>}
        {optionsState.error && <PortalState tone="error" title="Filter options could not be loaded" description={optionsState.error} actionLabel="Retry filter options" onAction={retryOptions} />}
      </div>
      {list.loading && <PortalState tone="loading" title="Loading slot-change requests" description="Retrieving requests for your workspace." />}
      {list.error && <PortalState tone="error" title="Requests couldn’t be loaded" description={list.error} actionLabel="Try again" onAction={reload} />}
      {data && !list.error && !list.loading && <section className="data-card" aria-label="Request results">
        {data.items.length
          ? <SlotChangeTable items={data.items} selectedId={selectedId} onSelect={setSelectedId} />
          : <PortalState tone={search || Object.values(filters).some(Boolean) ? 'filtered' : 'empty'} title={search || Object.values(filters).some(Boolean) ? 'No matching slot-change requests' : 'No slot-change requests yet'} description={search || Object.values(filters).some(Boolean) ? 'Try a different student ID, name or course code, or adjust the filters.' : 'Requests will appear here when an advising student asks to change an assigned slot.'} />}
      </section>}
      {data && data.total > PAGE_SIZE && <nav className="sc-pagination" aria-label="Request pages">
        <button type="button" className="secondary" disabled={list.loading || page <= 1} onClick={() => changePage(page - 1)}>Previous</button>
        <span>Page {data.page} of {Math.ceil(data.total / data.limit)} · {data.total} requests</span>
        <button type="button" className="secondary" disabled={list.loading || page * PAGE_SIZE >= data.total} onClick={() => changePage(page + 1)}>Next</button>
      </nav>}
    </div>

    {selectedId && <SlotChangeDetailDrawer requestId={selectedId} onClose={closeDrawer} onChanged={reload} />}
  </div>;
}
