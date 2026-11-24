import FilterFields from '../../components/layout/FilterFields';
import PortalSelect from '../../components/common/PortalSelect';
import FilterToolbar from '../../components/layout/FilterToolbar';
import ToolbarSearch from '../../components/layout/ToolbarSearch';
import RowActionsModal from '../../components/layout/RowActionsModal';
import { useCallback, useState } from 'react';
import { CalendarDays, Plus } from 'lucide-react';
import { openTableRow } from '../../utils/tableRowAction';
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
  const [searchText, setSearchText] = useState(''), [draft, setDraft] = useState(EMPTY_FILTERS);
  const [duplicate, setDuplicate] = useState(null), [deleting, setDeleting] = useState(null);
  const [selectedTerm, setSelectedTerm] = useState(null);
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
  const changeFilter = (key, value) => { setDraft(d => ({ ...d, [key]: value })); setQuery(q => ({ ...q, [key]: value, page: 1 })); };
  const clearFilters = () => { setDraft(EMPTY_FILTERS); setQuery(q => ({ ...q, ...EMPTY_FILTERS, page: 1 })); };
  const items = resource.data?.items || [];
  const showTable = !resource.loading && !resource.error && items.length > 0;
  const years = resource.data?.academicYears || (query.academicYear ? [query.academicYear] : []);
  return <><div className="page-heading"><div><p className="eyebrow">ACADEMIC MANAGEMENT</p><h1>Academic terms</h1><p>Manage your academic calendar and advising deadlines.</p></div><div className="portal-page-actions"><button className="primary" onClick={() => setModal('create')}><Plus size={18} />Create term</button></div></div>
    {notice && <SuccessNotice key={notice.id} title={notice.title} message={notice.message} onDone={dismissNotice} />}
    <div className="terms-toolbar">
      <FilterToolbar filterCount={['season', 'status', 'academicYear'].filter(key => query[key]).length}
        search={<ToolbarSearch value={searchText} onChange={setSearchText} onSearch={applySearch} active={Boolean(query.search)} loading={resource.loading}
          label="Search terms" placeholder="Search by term name…" />}>
        <div className="toolbar-filter-panel">
          <form className="toolbar-filter-form" onSubmit={event => event.preventDefault()}>
            <FilterFields><label>Season<PortalSelect label="Season" value={draft.season} onChange={e => changeFilter('season', e.target.value)}><option value="">All seasons</option>{['Winter', 'Spring', 'Summer'].map(value => <option key={value}>{value}</option>)}</PortalSelect></label>
            <label>Status<PortalSelect label="Term status" value={draft.status} onChange={e => changeFilter('status', e.target.value)}><option value="">All statuses</option>{['Current', 'Upcoming', 'Active', 'Past'].map(value => <option key={value}>{value}</option>)}</PortalSelect></label>
            <label>Academic year<PortalSelect label="Academic year" value={draft.academicYear} onChange={e => changeFilter('academicYear', e.target.value)}><option value="">All academic years</option>{years.map(value => <option key={value}>{value}</option>)}</PortalSelect></label></FilterFields>
            <div className="toolbar-filter-actions"><button type="button" className="secondary" onClick={clearFilters}>Clear filters</button></div>
          </form>
        </div>
      </FilterToolbar>
    </div>
    <section className="data-card terms-card">
      <ResourceState loading={resource.loading} error={resource.error} empty={resource.data?.items.length === 0} emptyText="No academic terms found." retry={resource.reload} />
      {showTable && <div className="terms-count">Showing <strong>{items.length}</strong> of <strong>{resource.data.total ?? items.length}</strong> terms</div>}
      {showTable && <div className="table-scroll"><table className="terms-table"><caption className="sr-only">Academic terms and deadlines. The current term appears first.</caption><thead><tr><th>Term</th><th>Term dates</th><th>Teaching dates</th><th>Advising deadline<span className="term-header-timezone">Africa/Cairo</span></th><th>Swap deadline<span className="term-header-timezone">Africa/Cairo</span></th></tr></thead><tbody>{items.map((term, index) => {
        const state = termState(term, now);
        return <tr key={term._id} className={`table-row-openable${term.isCurrent ? ' term-current-row' : ''}`} style={{ '--row-index': index }} onClick={event => openTableRow(event, () => setSelectedTerm(term))}>
          <td><button type="button" className="term-name text-button" aria-label={`Open actions for ${term.name}`} onClick={() => setSelectedTerm(term)}><span className={`term-avatar${term.isCurrent ? ' is-current' : ''}`} aria-hidden="true"><CalendarDays size={15} /></span><span><strong>{term.name}</strong><span className="cell-subtitle">{term.academicYear} · {term.season}</span><span className={`term-state-pill${STATE_CLASS[state]}`}>{state}</span></span></button></td>
          <td>{displayDate(term.termStartDate)}<span className="cell-subtitle">to {displayDate(term.termEndDate)}</span></td>
          <td>{displayDate(term.teachingStartDate)}<span className="cell-subtitle">to {displayDate(term.teachingEndDate)}</span></td>
          <td><Deadline value={term.advisingDeadline} now={now} /></td>
          <td><Deadline value={term.normalStudentSwapDeadline} now={now} /></td>
        </tr>;
      })}</tbody></table></div>}
      {!resource.loading && resource.data && <Pagination noun="terms" data={resource.data} page={query.page} onPage={page => setQuery(q => ({ ...q, page }))} />}
    </section><p className="page-note">Deadline times are displayed in Africa/Cairo. The current term is pinned first when it matches your filters.</p>
    {selectedTerm && <RowActionsModal title={selectedTerm.name} subtitle="Academic term summary and actions" onClose={() => setSelectedTerm(null)}
      facts={[
        ['Status', termState(selectedTerm, now)],
        ['Academic year', selectedTerm.academicYear],
        ['Term dates', `${displayDate(selectedTerm.termStartDate)} to ${displayDate(selectedTerm.termEndDate)}`],
        ['Teaching dates', `${displayDate(selectedTerm.teachingStartDate)} to ${displayDate(selectedTerm.teachingEndDate)}`],
        ['Advising deadline', displayDeadline(selectedTerm.advisingDeadline)],
        ['Swap deadline', displayDeadline(selectedTerm.normalStudentSwapDeadline)],
      ]}
      actions={<>
        <button type="button" className="record-action-button" disabled={hasTermEnded(selectedTerm, now)} onClick={() => { setModal(selectedTerm._id); setSelectedTerm(null); }}>Edit term</button>
        <button type="button" className="record-action-button is-filled" onClick={() => { setDuplicate(duplicateTermValues(selectedTerm)); setSelectedTerm(null); }}>Duplicate term</button>
        {!selectedTerm.isCurrent && new Date(selectedTerm.termStartDate) > now && <button type="button" className="record-action-button is-danger" onClick={() => { setDeleting(selectedTerm); setDeleteError(''); setSelectedTerm(null); }}>Delete term</button>}
      </>} />}
    {modal === 'create' && <CreateTermModal onClose={() => setModal(null)} onSuccess={saved => success('create', saved)} />}
    {duplicate && <CreateTermModal initialValues={duplicate} onClose={() => setDuplicate(null)} onSuccess={saved => success('duplicate', saved)} />}
    {modal && modal !== 'create' && <RecordModal key={modal} id={modal} loader={getTerm} onClose={() => setModal(null)}>{term => <EditTermModal term={term} onClose={() => setModal(null)} onSuccess={saved => success('edit', saved)} />}</RecordModal>}
    {deleting && <DeleteTermDialog term={deleting} busy={deleteBusy} error={deleteError} onConfirm={confirmDelete} onClose={() => { if (!deleteBusy) setDeleting(null); }} />}
  </>;
}
