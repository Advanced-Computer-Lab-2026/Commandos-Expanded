import RefreshButton from '../../components/layout/RefreshButton';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle } from 'lucide-react';
import * as api from '../../api/extraHoursWorkflowApi';
import ExtraHoursRequestsTable from '../../components/coordinator/ExtraHoursRequestsTable';
import ExtraHoursSearchBar from '../../components/coordinator/ExtraHoursSearchBar';
import ExtraHoursFilterPanel from '../../components/coordinator/ExtraHoursFilterPanel';
import ExtraHoursDecisionModal from '../../components/coordinator/ExtraHoursDecisionModal';
import './extraHoursRequests.css';

const emptyFilters = { studentId: '', advisorId: [], decision: [], settlementOption: [], settlementStatus: [] };
const hasFilters = filters => Object.values(filters).some(value => value.length > 0);

const ExtraHoursRequestsPage = () => {
  const [requests, setRequests] = useState([]);
  const [studentSearch, setStudentSearch] = useState('');
  const [filters, setFilters] = useState(emptyFilters);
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
    <div className="extra-hours-page">
      <header className="eh-page-heading">
        <div>
          <p className="eh-eyebrow">COORDINATOR WORKSPACE</p>
          <h1>Extra-hours requests</h1>
          <p>Review applications, verify course charges, and record your decision.</p>
        </div>
        <RefreshButton label="Refresh" onClick={fetchRequests} disabled={loading} />
      </header>

      <section className="eh-toolbar eh-multi-filter-toolbar" aria-label="Search and filter requests">
        <ExtraHoursSearchBar value={studentSearch} onChange={setStudentSearch} onSearch={updateStudentFilter} />
        <ExtraHoursFilterPanel
          filters={filters}
          options={filterOptions}
          onFilterChange={newFilters => {
            setPage(1);
            setFilters(newFilters);
            if (!newFilters.studentId) setStudentSearch('');
          }}
        />
        {hasFilters(filters) && <button type="button" className="text-button eh-reset-filters" onClick={() => { setStudentSearch(''); setPage(1); setFilters(emptyFilters); }}>Reset filters</button>}
      </section>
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
          <ExtraHoursRequestsTable requests={requests.slice((currentPage - 1) * pageSize, currentPage * pageSize)} onSelectRequest={openRequest} filtered={hasFilters(filters)} onClearFilters={() => { setStudentSearch(''); setPage(1); setFilters(emptyFilters); }} />
        )}
        {!loading && !error && requests.length > pageSize && <nav className="portal-pagination" aria-label="Extra-hours results pages">
          <span>{(currentPage - 1) * pageSize + 1}–{Math.min(currentPage * pageSize,requests.length)} of {requests.length}</span>
          <button type="button" className="secondary" disabled={currentPage === 1} onClick={() => { setPage(currentPage - 1); resultsHeading.current?.scrollIntoView({block:'start'}); }}>Previous</button>
          <button type="button" className="secondary" disabled={currentPage === pages} onClick={() => { setPage(currentPage + 1); resultsHeading.current?.scrollIntoView({block:'start'}); }}>Next</button>
        </nav>}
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
