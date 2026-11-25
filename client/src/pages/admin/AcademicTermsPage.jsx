import PortalSelect from '../../components/common/PortalSelect';
import RequestFilterToolbar from '../../components/layout/RequestFilterToolbar';
import ClickableTableRow from '../../components/common/ClickableTableRow';
import TermDetailModal from '../../components/admin/TermDetailModal';
import { useCallback, useState } from 'react';
import { CalendarDays, Copy, Plus } from 'lucide-react';
import { listTerms, getTerm, deleteTerm } from '../../api/academicTermApi';
import CreateTermModal from '../../components/admin/CreateTermModal';
import EditTermModal from '../../components/admin/EditTermModal';
import DeleteTermDialog from '../../components/admin/DeleteTermDialog';
import RecordModal from '../../components/admin/RecordModal';
import ResourceState, { Pagination } from '../../components/admin/ResourceState';
import SuccessNotice from '../../components/admin/SuccessNotice';
import { useResource, displayDate, displayDeadline } from '../../components/admin/adminHooks';
import { hasTermEnded } from '../../components/admin/termDates';
import { duplicateTermValues } from '../../components/admin/duplicateTerm';

const EMPTY_FILTERS = { season: '', status: '', academicYear: '' };
const TITLES = { create: ['Term created', 'created'], edit: ['Term updated', 'saved'], duplicate: ['Term duplicated', 'created'] };
const termState = (term, now) => term.isCurrent ? 'Current' : new Date(term.termStartDate) > now ? 'Upcoming' : hasTermEnded(term, now) ? 'Past' : 'Active';
const STATE_CLASS = { Current: ' is-current', Upcoming: ' is-upcoming', Active: ' is-open', Past: '' };
function Deadline({ value, now }) {
  const closed = new Date(value) <= now;
  return <>{displayDeadline(value)}<span className={`term-state-pill${closed ? '' : ' is-open'}`}>{closed ? 'Closed' : 'Open'}</span></>;
}

export default function AcademicTermsPage() {
  const [query, setQuery] = useState({ page: 1, search: '', ...EMPTY_FILTERS });
  const [modal, setModal] = useState(null), [notice, setNotice] = useState(null);
  const [viewing, setViewing] = useState(null);
  const [duplicate, setDuplicate] = useState(null), [deleting, setDeleting] = useState(null);
  const [deleteBusy, setDeleteBusy] = useState(false), [deleteError, setDeleteError] = useState('');
  const resource = useResource(listTerms, query);
  const now = new Date(resource.data?.serverNow || 0);
  const dismissNotice = useCallback(() => setNotice(null), []);
  function success(kind, saved) {
    const name = saved?.name || saved?.term?.name, [title, verb] = TITLES[kind];
    setModal(null); setDuplicate(null);
    setNotice({ id: Date.now(), title, message: `${name || 'The academic term'} was ${verb} successfully.` });
    resource.reload();
  }
  async function confirmDelete() {
    if (deleteBusy) return;
    setDeleteBusy(true); setDeleteError('');
    try {
      await deleteTerm(deleting._id, deleting.updatedAt);
      setNotice({ id: Date.now(), title: 'Term deleted', message: `${deleting.name} was deleted.` }); setDeleting(null);
      if (query.page > 1 && resource.data?.items.length === 1) setQuery(q => ({ ...q, page: q.page - 1 }));
      else resource.reload();
    } catch (error) { setDeleteError(error.response?.data?.message || 'The term could not be deleted.'); }
    finally { setDeleteBusy(false); }
  }
  const applySearch = text => setQuery(q => ({ ...q, search: text, page: 1 }));
  const changeFilter = (key, value) => setQuery(previous => ({ ...previous, [key]: value, page: 1 }));
  const items = resource.data?.items || [];
  const showTable = !resource.loading && !resource.error && items.length > 0;
  const years = resource.data?.academicYears || (query.academicYear ? [query.academicYear] : []);
  return <><div className="page-heading"><div><p className="eyebrow">ACADEMIC MANAGEMENT</p><h1>Academic terms</h1><p>Manage your academic calendar and advising deadlines.</p></div><div className="portal-page-actions"><button className="primary" onClick={() => setModal('create')}><Plus size={18} />Create term</button></div></div>
    {notice && <SuccessNotice key={notice.id} title={notice.title} message={notice.message} onDone={dismissNotice} />}
    <div className="terms-toolbar">
      <RequestFilterToolbar value={query.search} onSearch={applySearch} label="Search terms" placeholder="Search by term name…" filterCount={3}>
        <label>Season<PortalSelect label="Season" value={query.season} onChange={event => changeFilter('season', event.target.value)}><option value="">All seasons</option>{['Winter', 'Spring', 'Summer'].map(value => <option key={value}>{value}</option>)}</PortalSelect></label>
        <label>Status<PortalSelect label="Term status" value={query.status} onChange={event => changeFilter('status', event.target.value)}><option value="">All statuses</option>{['Current', 'Upcoming', 'Active', 'Past'].map(value => <option key={value}>{value}</option>)}</PortalSelect></label>
        <label>Academic year<PortalSelect label="Academic year" value={query.academicYear} onChange={event => changeFilter('academicYear', event.target.value)}><option value="">All academic years</option>{years.map(value => <option key={value}>{value}</option>)}</PortalSelect></label>
      </RequestFilterToolbar>
    </div>
    <section className="data-card terms-card">
      <ResourceState loading={resource.loading} error={resource.error} empty={resource.data?.items.length === 0} emptyText="No academic terms found." retry={resource.reload} />
      {showTable && <div className="terms-count">Showing <strong>{items.length}</strong> of <strong>{resource.data.total ?? items.length}</strong> terms</div>}
      {showTable && <div className="table-scroll"><table className="terms-table"><caption className="sr-only">Academic terms and deadlines. The current term appears first.</caption><thead><tr><th>Term</th><th>Term dates</th><th>Teaching dates</th><th>Advising deadline<span className="term-header-timezone">Africa/Cairo</span></th><th>Swap deadline<span className="term-header-timezone">Africa/Cairo</span></th><th>Action</th></tr></thead><tbody>{items.map((term, index) => {
        const state = termState(term, now), ended = hasTermEnded(term, now);
        return <ClickableTableRow key={term._id} label={`View details for ${term.name}`} onOpen={() => setViewing(term._id)} className={term.isCurrent ? 'term-current-row' : undefined} style={{ '--row-index': index }}>
          <td><div className="term-name"><span className={`term-avatar${term.isCurrent ? ' is-current' : ''}`} aria-hidden="true"><CalendarDays size={15} /></span><div><strong>{term.name}</strong><span className="cell-subtitle">{term.academicYear} · {term.season}</span><span className={`term-state-pill${STATE_CLASS[state]}`}>{state}</span></div></div></td>
          <td>{displayDate(term.termStartDate)}<span className="cell-subtitle">to {displayDate(term.termEndDate)}</span></td>
          <td>{displayDate(term.teachingStartDate)}<span className="cell-subtitle">to {displayDate(term.teachingEndDate)}</span></td>
          <td><Deadline value={term.advisingDeadline} now={now} /></td>
          <td><Deadline value={term.normalStudentSwapDeadline} now={now} /></td>
          <td><div className="offering-row-actions"><button type="button" className="row-action-button" disabled={ended} title={ended ? 'Ended terms cannot be edited' : `Edit ${term.name}`} aria-label={'Edit ' + term.name} onClick={() => setModal(term._id)}>Edit</button>
            <button type="button" className="row-action-button" onClick={() => setDuplicate(duplicateTermValues(term))}><Copy size={15} aria-hidden="true" />Duplicate term</button></div></td>
        </ClickableTableRow>;
      })}</tbody></table></div>}
      {!resource.loading && resource.data && <Pagination noun="terms" data={resource.data} page={query.page} onPage={page => setQuery(q => ({ ...q, page }))} />}
    </section><p className="page-note">Deadline times are displayed in Africa/Cairo. The current term is pinned first when it matches your filters.</p>
    {modal === 'create' && <CreateTermModal onClose={() => setModal(null)} onSuccess={saved => success('create', saved)} />}
    {duplicate && <CreateTermModal initialValues={duplicate} onClose={() => setDuplicate(null)} onSuccess={saved => success('duplicate', saved)} />}
    {modal && modal !== 'create' && <RecordModal key={modal} id={modal} loader={getTerm} onClose={() => setModal(null)}>{term => <EditTermModal term={term} onClose={() => setModal(null)} onSuccess={saved => success('edit', saved)} />}</RecordModal>}
    {viewing && <RecordModal key={viewing} id={viewing} loader={getTerm} onClose={() => setViewing(null)}>{term => <TermDetailModal term={term} now={now} onClose={() => setViewing(null)} onDelete={() => { setViewing(null); setDeleting(term); setDeleteError(''); }} />}</RecordModal>}
    {deleting && <DeleteTermDialog term={deleting} busy={deleteBusy} error={deleteError} onConfirm={confirmDelete} onClose={() => { if (!deleteBusy) setDeleting(null); }} />}
  </>;
}
