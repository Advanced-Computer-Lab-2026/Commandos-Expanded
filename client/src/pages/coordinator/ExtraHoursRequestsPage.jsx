import RefreshButton from '../../components/layout/RefreshButton';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle } from 'lucide-react';
import * as api from '../../api/extraHoursWorkflowApi';
import ExtraHoursRequestsTable from '../../components/coordinator/ExtraHoursRequestsTable';
import SearchAndFilterBar from '../../components/layout/SearchAndFilterBar';
import ToolbarSearch from '../../components/layout/ToolbarSearch';
import PageNumbers from '../../components/common/PageNumbers';
import ExtraHoursFilterPanel from '../../components/coordinator/ExtraHoursFilterPanel';
import ExtraHoursDecisionModal from '../../components/coordinator/ExtraHoursDecisionModal';
import './extraHoursRequests.css';

const emptyFilters = { studentId: '', advisorId: [], decision: [], settlementOption: [], settlementStatus: [] };
const hasFilters = filters => Object.values(filters).some(value => value.length > 0);

const ExtraHoursRequestsPage = () => {
  const [requests, setRequests] = useState([]);
  const [studentSearch, setStudentSearch] = useState('');
  const [filters, setFilters] = useState(emptyFilters);
  const [draftFilters, setDraftFilters] = useState(emptyFilters);
  const [selectedRequest, setSelectedRequest] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filterOptions, setFilterOptions] = useState(null);
  const [reviewLoading, setReviewLoading] = useState(false);
  const [page, setPage] = useState(1);
  const resultsHeading = useRef(null);
  const pageSize = 15;
  const pages = Math.max(1, Math.ceil(requests.length / pageSize));
  const currentPage = Math.min(page, pages);

  useEffect(() => {
    let cancelled = false;
    api.fetchExtraHoursFilterOptions().then(data => { if (!cancelled) setFilterOptions(data); })
      .catch(failure => { if (!cancelled) setError(failure.response?.data?.message || 'Could not load request filters.'); });
    return () => { cancelled = true; };
  }, []);

  const openRequest = async request => {
    setReviewLoading(true); setError('');
    try { setSelectedRequest(await api.fetchRequestDetails(request._id)); }
    catch (failure) { setError(failure.response?.data?.message || 'Could not load request eligibility.'); }
    finally { setReviewLoading(false); }
  };

  const updateStudentFilter = useCallback(studentId => {
    setPage(1);
    setFilters(previous => previous.studentId === studentId ? previous : { ...previous, studentId });
  }, []);

  const fetchRequests = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await api.fetchExtraHoursRequests(filters);
      setRequests(data);
    } catch (err) {
      setError(err.response?.data?.message || 'We couldn’t load extra-hours requests. Please try again.');
    } finally {
      setLoading(false);
    }
  }, [filters]);

  useEffect(() => {
    let cancelled = false;
    api.fetchExtraHoursRequests(filters).then(data => {
      if (!cancelled) { setRequests(data); setError(''); }
    }).catch(err => {
      if (!cancelled) setError(err.response?.data?.message || 'We couldn’t load extra-hours requests. Please try again.');
    }).finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [filters]);

  const resetAll = () => { setStudentSearch(''); setPage(1); setFilters(emptyFilters); setDraftFilters(emptyFilters); };

  const handleDecision = async (requestId, decisionData) => {
    try {
      await api.decideExtraHoursRequest(requestId, decisionData);
      setSelectedRequest(null);
      await fetchRequests();
    } catch (err) {
      throw new Error(err.response?.data?.message || 'The decision could not be saved.', { cause: err });
    }
  };

  return (
    <div className="extra-hours-page eh-requests-page">
      <header className="eh-page-heading">
        <div>
          <p className="eh-eyebrow">COORDINATOR WORKSPACE</p>
          <h1>Extra-hours requests</h1>
          <p>Review applications, verify course charges, and record your decision.</p>
        </div>
        <RefreshButton label="Refresh" onClick={fetchRequests} disabled={loading} />
      </header>

      <SearchAndFilterBar onMoreFiltersOpen={() => setDraftFilters(filters)} filters={[
        { key: 'advisorId', label: 'Advisor', value: filters.advisorId, options: (filterOptions?.advisors || []).map(item => ({ value: item._id, label: item.fullName })) },
        { key: 'decision', label: 'Decision', value: filters.decision, options: (filterOptions?.decisions || ['Pending', 'Approved', 'Rejected']).map(value => ({ value, label: value })) },
        { key: 'settlementOption', label: 'Settlement', value: filters.settlementOption, options: (filterOptions?.settlementOptions || ['None', 'Wallet', 'Payment Gateway', 'Deferred Installment']).map(value => ({ value, label: value })) },
      ]} onFilterChange={(key, value) => { setPage(1); setLoading(true); setFilters(previous => ({ ...previous, [key]: value })); setDraftFilters(previous => ({ ...previous, [key]: value })); }} filterCount={['advisorId', 'decision', 'settlementOption', 'settlementStatus'].filter(key => filters[key].length > 0).length}
        search={<ToolbarSearch value={studentSearch} onChange={setStudentSearch} onSearch={updateStudentFilter} active={Boolean(filters.studentId)}
          label="Search by student ID" placeholder="Search by student ID" />}>
        <div className="toolbar-filter-panel">
          <form className="toolbar-filter-form" onSubmit={event => { event.preventDefault(); setPage(1); setFilters(current => ({ ...draftFilters, studentId: current.studentId })); }}>
            <ExtraHoursFilterPanel filters={draftFilters} options={filterOptions} onFilterChange={setDraftFilters} />
            <div className="toolbar-filter-actions">
              <button type="submit" className="primary">Apply filters</button>
              <button type="button" className="secondary" disabled={!hasFilters(filters) && !hasFilters(draftFilters)} onClick={resetAll}>Clear filters</button>
            </div>
          </form>
        </div>
      </SearchAndFilterBar>
      {reviewLoading && <p role="status">Checking current request eligibility…</p>}

      <section id="extra-hours-queue" className="eh-results-card" aria-label="Extra-hours request results" aria-busy={loading}>
        <div className="eh-results-heading" ref={resultsHeading}>
          <div><h2>Request queue</h2><p>{requests.length} {requests.length === 1 ? 'request' : 'requests'} in the current view</p></div>
          {requests.some(request => request.coordinatorDecision === 'Pending') && (
            <span className="eh-pending-count">{requests.filter(request => request.coordinatorDecision === 'Pending').length} awaiting review</span>
          )}
        </div>

        {error ? (
          <div className="eh-load-error" role="alert">
            <AlertCircle size={20} />
            <div><strong>Requests couldn’t be loaded</strong><p>{error}</p></div>
            <button type="button" className="eh-button eh-button-secondary" onClick={fetchRequests}>Try again</button>
          </div>
        ) : loading ? (
          <div className="eh-loading-state" role="status"><span className="eh-spinner" /> Loading requests…</div>
        ) : (
          <ExtraHoursRequestsTable requests={requests.slice((currentPage - 1) * pageSize, currentPage * pageSize)} onSelectRequest={openRequest} filtered={hasFilters(filters)} onClearFilters={resetAll} />
        )}
        {!loading && !error && requests.length > pageSize && <PageNumbers page={currentPage} total={requests.length} limit={pageSize} noun="requests" onPage={next => { setPage(next); resultsHeading.current?.scrollIntoView({ block: 'start' }); }} />}
      </section>

      {selectedRequest && (
        <ExtraHoursDecisionModal
          inline
          request={selectedRequest}
          onClose={() => setSelectedRequest(null)}
          onDecide={handleDecision}
        />
      )}

    </div>
  );
};

export default ExtraHoursRequestsPage;
