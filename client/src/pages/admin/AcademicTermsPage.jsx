import PortalSelect from '../../components/common/PortalSelect';
import { useState } from 'react';
import { Plus, Pencil, Copy, Trash2 } from 'lucide-react';
import { listTerms, getTerm, deleteTerm } from '../../api/academicTermApi';
import CreateTermModal from '../../components/admin/CreateTermModal';
import EditTermModal from '../../components/admin/EditTermModal';
import RecordModal from '../../components/admin/RecordModal';
import Modal from '../../components/admin/Modal';
import ResourceState, { Pagination } from '../../components/admin/ResourceState';
import { useResource, displayDate, displayDeadline } from '../../components/admin/adminHooks';
import { hasTermEnded } from '../../components/admin/termDates';
import { duplicateTermValues } from '../../components/admin/duplicateTerm';

function TermPill({ children, tone = 'neutral' }) {
  return <span className={`term-state term-state-${tone}`}>{children}</span>;
}
function termState(term, now) {
  return term.isCurrent ? 'Current' : new Date(term.termStartDate) > now ? 'Upcoming' : hasTermEnded(term, now) ? 'Past' : 'Active';
}
function Deadline({ value, now }) {
  const closed = new Date(value) <= now;
  return <><span>{displayDeadline(value)}</span><span className="cell-subtitle"><TermPill tone={closed ? 'neutral' : 'success'}>{closed ? 'Closed' : 'Open'}</TermPill></span></>;
}
export default function AcademicTermsPage() {
  const [query, setQuery] = useState({ page: 1, search: '', season: '', status: '', academicYear: '' });
  const [modal, setModal] = useState(null), [notice, setNotice] = useState('');
  const [duplicate, setDuplicate] = useState(null), [deleting, setDeleting] = useState(null);
  const [deleteBusy, setDeleteBusy] = useState(false), [deleteError, setDeleteError] = useState('');
  const resource = useResource(listTerms, query);
  const now = new Date(resource.data?.serverNow || 0);
  function success() { setModal(null); setDuplicate(null); setNotice('Academic term saved.'); resource.reload(); }
  function filter(key, value) { setQuery(previous => ({ ...previous, [key]: value, page: 1 })); }
  async function confirmDelete() {
    if (deleteBusy) return;
    setDeleteBusy(true); setDeleteError('');
    try {
      await deleteTerm(deleting._id, deleting.updatedAt);
      setNotice(`${deleting.name} deleted.`); setDeleting(null);
      if (query.page > 1 && resource.data?.items.length === 1) setQuery(previous => ({ ...previous, page: previous.page - 1 }));
      else resource.reload();
    } catch (error) { setDeleteError(error.response?.data?.message || 'The term could not be deleted.'); }
    finally { setDeleteBusy(false); }
  }
  return <div className="academic-terms-page">
    <div className="page-heading"><div><h1>Academic terms</h1><p>Set term and teaching dates, plus advising and whole-schedule swap deadlines.</p></div><button type="button" className="primary" onClick={() => setModal('create')}><Plus size={18} />Create term</button></div>
    {notice && <p role="status" className="success-message">{notice}</p>}
    <section className="data-card">
      <div className="toolbar term-filters">
        <label>Search terms<input type="search" placeholder="Search by term name" value={query.search} onChange={event => filter('search', event.target.value)} /></label>
        <label>Season<PortalSelect label="Season" value={query.season} onChange={event => filter('season', event.target.value)}><option value="">All seasons</option>{['Winter', 'Spring', 'Summer'].map(value => <option key={value}>{value}</option>)}</PortalSelect></label>
        <label>Status<PortalSelect label="Term status" value={query.status} onChange={event => filter('status', event.target.value)}><option value="">All statuses</option>{['Current', 'Upcoming', 'Active', 'Past'].map(value => <option key={value}>{value}</option>)}</PortalSelect></label>
        <label>Academic year<PortalSelect label="Academic year" value={query.academicYear} onChange={event => filter('academicYear', event.target.value)}><option value="">All academic years</option>{(resource.data?.academicYears || (query.academicYear ? [query.academicYear] : [])).map(value => <option key={value}>{value}</option>)}</PortalSelect></label>
        {Object.entries(query).some(([key, value]) => key !== 'page' && value) && <button type="button" className="text-button" onClick={() => setQuery({ page: 1, search: '', season: '', status: '', academicYear: '' })}>Clear filters</button>}
      </div>
      <ResourceState loading={resource.loading} error={resource.error} empty={resource.data?.items.length === 0} emptyText="No academic terms found." retry={resource.reload} />
      {!resource.loading && !resource.error && resource.data?.items.length > 0 && <div className="table-scroll"><table className="academic-terms-table">
        <caption className="sr-only">Academic terms and deadlines. The current term appears first.</caption>
        <thead><tr><th>Term</th><th>Term dates</th><th>Teaching dates</th><th>Advising deadline<span className="term-header-timezone">Africa/Cairo</span></th><th>Swap deadline<span className="term-header-timezone">Africa/Cairo</span></th><th>Actions</th></tr></thead>
        <tbody>{resource.data.items.map(term => {
          const state = termState(term, now);
          return <tr key={term._id} className={term.isCurrent ? 'term-current-row' : undefined}>
            <td><strong>{term.name}</strong><span className="cell-subtitle">{term.academicYear} · {term.season}</span><span className="cell-subtitle"><TermPill tone={term.isCurrent ? 'success' : state === 'Upcoming' ? 'upcoming' : 'neutral'}>{state}</TermPill></span></td>
            <td>{displayDate(term.termStartDate)}<span className="cell-subtitle">to {displayDate(term.termEndDate)}</span></td>
            <td>{displayDate(term.teachingStartDate)}<span className="cell-subtitle">to {displayDate(term.teachingEndDate)}</span></td>
            <td><Deadline value={term.advisingDeadline} now={now} /></td><td><Deadline value={term.normalStudentSwapDeadline} now={now} /></td>
            <td><div className="term-row-actions">
              <button type="button" className="text-button" disabled={hasTermEnded(term, now)} title={hasTermEnded(term, now) ? 'Ended terms cannot be edited' : `Edit ${term.name}`} aria-label={`Edit ${term.name}`} onClick={() => setModal(term._id)}><Pencil size={14} aria-hidden="true" /> Edit</button>
              <button type="button" className="text-button" aria-label={`Duplicate ${term.name}`} onClick={() => setDuplicate(duplicateTermValues(term))}><Copy size={14} aria-hidden="true" /> Duplicate</button>
              {!term.isCurrent && new Date(term.termStartDate) > now && <button type="button" className="text-button term-delete" aria-label={`Delete ${term.name}`} onClick={() => { setDeleting(term); setDeleteError(''); }}><Trash2 size={14} aria-hidden="true" /> Delete</button>}
            </div></td>
          </tr>;
        })}</tbody>
      </table></div>}
      {!resource.loading && resource.data && <Pagination data={resource.data} page={query.page} onPage={page => setQuery(previous => ({ ...previous, page }))} />}
    </section><p className="page-note">The current term is pinned first when it matches your filters.</p>
    {modal === 'create' && <CreateTermModal onClose={() => setModal(null)} onSuccess={success} />}
    {duplicate && <CreateTermModal initialValues={duplicate} onClose={() => setDuplicate(null)} onSuccess={success} />}
    {modal && modal !== 'create' && <RecordModal key={modal} id={modal} loader={getTerm} onClose={() => setModal(null)}>{term => <EditTermModal term={term} onClose={() => setModal(null)} onSuccess={success} />}</RecordModal>}
    {deleting && <Modal title={`Delete ${deleting.name}?`} onClose={() => { if (!deleteBusy) setDeleting(null); }} busy={deleteBusy}>
      <div className="modal-body"><p>This permanently deletes the unstarted term. Terms with related records cannot be deleted.</p>{deleteError && <p className="form-error" role="alert">{deleteError}</p>}</div>
      <div className="modal-actions"><button type="button" className="secondary" data-autofocus disabled={deleteBusy} onClick={() => setDeleting(null)}>Cancel</button><button type="button" className="danger" disabled={deleteBusy} onClick={confirmDelete}>{deleteBusy ? 'Deleting…' : 'Delete term'}</button></div>
    </Modal>}
  </div>;
}
