import PortalSelect from '../../components/common/PortalSelect';
import RefreshButton from '../../components/layout/RefreshButton';
import ToolbarSearch from '../../components/layout/ToolbarSearch';
import { useCallback, useState } from 'react';
import { CalendarDays, Plus } from 'lucide-react';
import { listTerms, getTerm } from '../../api/academicTermApi';
import CreateTermModal from '../../components/admin/CreateTermModal';
import EditTermModal from '../../components/admin/EditTermModal';
import RecordModal from '../../components/admin/RecordModal';
import ResourceState, { Pagination } from '../../components/admin/ResourceState';
import SuccessNotice from '../../components/admin/SuccessNotice';
import { useResource, displayDate, displayDeadline } from '../../components/admin/adminHooks';

const isClosed = deadline => new Date(deadline) < new Date();
const statePill = closed => <span className={`term-state-pill${closed ? '' : ' is-open'}`}>{closed ? 'Closed' : 'Open'}</span>;

export default function AcademicTermsPage() {
  const [query, setQuery] = useState({ page: 1, search: '', season: '' }), [modal, setModal] = useState(null), [notice, setNotice] = useState(null);
  const [searchText, setSearchText] = useState('');
  const resource = useResource(listTerms, query);
  const dismissNotice = useCallback(() => setNotice(null), []);
  function success(kind, saved) {
    const name = saved?.name || saved?.term?.name;
    setModal(null);
    setNotice({ id: Date.now(), title: kind === 'create' ? 'Term created' : 'Term updated', message: name ? `${name} was ${kind === 'create' ? 'created' : 'saved'} successfully.` : `The academic term was ${kind === 'create' ? 'created' : 'saved'} successfully.` });
    resource.reload();
  }
  const applySearch = text => setQuery(q => ({ ...q, search: text, page: 1 }));
  const items = resource.data?.items || [];
  const showTable = !resource.loading && !resource.error && items.length > 0;
  return <><div className="page-heading"><div><p className="eyebrow">ACADEMIC MANAGEMENT</p><h1>Academic terms</h1><p>Manage your academic calendar and advising deadlines.</p></div><div className="portal-page-actions"><RefreshButton disabled={resource.loading} onClick={resource.reload} /><button className="primary" onClick={() => setModal('create')}><Plus size={18} />Create term</button></div></div>
    {notice && <SuccessNotice key={notice.id} title={notice.title} message={notice.message} onDone={dismissNotice} />}
    <div className="filter-toolbar terms-toolbar">
      <div className="filter-toolbar-row">
        <ToolbarSearch value={searchText} onChange={setSearchText} onSearch={applySearch} active={Boolean(query.search)} loading={resource.loading}
          label="Search terms" placeholder="Search by term name…" />
        <label className="terms-season">Season<PortalSelect label="Season" value={query.season} onChange={e => setQuery(q => ({ ...q, season: e.target.value, page: 1 }))}><option value="">All seasons</option>{['Winter', 'Spring', 'Summer'].map(x => <option key={x}>{x}</option>)}</PortalSelect></label>
      </div>
    </div>
    <section className="data-card terms-card">
      <ResourceState loading={resource.loading} error={resource.error} empty={resource.data?.items.length === 0} emptyText="No academic terms found." retry={resource.reload} />
      {showTable && <div className="terms-count">Showing <strong>{items.length}</strong> of <strong>{resource.data.total ?? items.length}</strong> terms</div>}
      {showTable && <div className="table-scroll"><table className="terms-table"><caption className="sr-only">Academic terms and deadlines</caption><thead><tr><th>Term</th><th>Term dates</th><th>Teaching dates</th><th>Advising deadline</th><th>Swap deadline</th><th>Action</th></tr></thead><tbody>{items.map((term, index) => <tr key={term._id} style={{ '--row-index': index }}>
        <td><div className="term-name"><span className={`term-avatar${term.isCurrent ? ' is-current' : ''}`} aria-hidden="true"><CalendarDays size={15} /></span><div><strong>{term.name}</strong><span className="cell-subtitle">{term.academicYear} · {term.season}</span></div>{term.isCurrent && <span className="term-current-pill">Current</span>}</div></td>
        <td>{displayDate(term.termStartDate)}<span className="cell-subtitle">to {displayDate(term.termEndDate)}</span></td>
        <td>{displayDate(term.teachingStartDate)}<span className="cell-subtitle">to {displayDate(term.teachingEndDate)}</span></td>
        <td>{displayDeadline(term.advisingDeadline)}{statePill(isClosed(term.advisingDeadline))}</td>
        <td>{displayDeadline(term.normalStudentSwapDeadline)}{statePill(isClosed(term.normalStudentSwapDeadline))}</td>
        <td><button type="button" className="row-action-button" aria-label={'Edit ' + term.name} onClick={() => setModal(term._id)}>Edit</button></td>
      </tr>)}</tbody></table></div>}
      {!resource.loading && resource.data && <Pagination noun="terms" data={resource.data} page={query.page} onPage={page => setQuery(q => ({ ...q, page }))} />}
    </section><p className="page-note">Deadline times are displayed in {Intl.DateTimeFormat().resolvedOptions().timeZone}.</p>
    {modal === 'create' && <CreateTermModal onClose={() => setModal(null)} onSuccess={saved => success('create', saved)} />}
    {modal && modal !== 'create' && <RecordModal key={modal} id={modal} loader={getTerm} onClose={() => setModal(null)}>{term => <EditTermModal term={term} onClose={() => setModal(null)} onSuccess={saved => success('edit', saved)} />}</RecordModal>}
  </>;
}
