import PortalSelect from '../../components/common/PortalSelect';
import RefreshButton from '../../components/layout/RefreshButton';
import { useState } from 'react';
import { CalendarDays, Plus, Pencil } from 'lucide-react';
import { listTerms, getTerm } from '../../api/academicTermApi';
import CreateTermModal from '../../components/admin/CreateTermModal';
import EditTermModal from '../../components/admin/EditTermModal';
import RecordModal from '../../components/admin/RecordModal';
import ResourceState, { Pagination } from '../../components/admin/ResourceState';
import { useResource, displayDate, displayDeadline } from '../../components/admin/adminHooks';
export default function AcademicTermsPage() {
  const [query, setQuery] = useState({ page: 1, search: '', season: '' }), [modal, setModal] = useState(null), [notice, setNotice] = useState('');
  const resource = useResource(listTerms, query);
  function success() { setModal(null); setNotice('Academic term saved.'); resource.reload(); }
  function filter(key, value) { setQuery(q => ({ ...q, [key]: value, page: 1 })); }
  return <><div className="page-heading"><div><p className="eyebrow">ACADEMIC MANAGEMENT</p><h1>Academic terms</h1><p>Manage your academic calendar and advising deadlines.</p></div><div className="portal-page-actions"><RefreshButton disabled={resource.loading} onClick={resource.reload} /><button className="primary" onClick={() => setModal('create')}><Plus size={18} />Create term</button></div></div>
    <div className="info-strip"><CalendarDays size={22} /><div><strong>A clear calendar for every semester</strong><p>Set teaching dates and the deadlines that govern advising and whole-schedule swaps.</p></div></div>
    {notice && <p role="status" className="success-message">{notice}</p>}
    <section className="data-card"><div className="toolbar"><label className="search-label">Search terms<input type="search" placeholder="Search by term name…" value={query.search} onChange={e => filter('search', e.target.value)} /></label><label>Season<PortalSelect label="Season" value={query.season} onChange={e => filter('season', e.target.value)}><option value="">All seasons</option>{['Winter', 'Spring', 'Summer'].map(x => <option key={x}>{x}</option>)}</PortalSelect></label></div>
      <ResourceState loading={resource.loading} error={resource.error} empty={resource.data?.items.length === 0} emptyText="No academic terms found." retry={resource.reload} />
      {!resource.loading && !resource.error && resource.data?.items.length > 0 && <div className="table-scroll"><table><caption className="sr-only">Academic terms and deadlines</caption><thead><tr><th>Term</th><th>Term dates</th><th>Teaching dates</th><th>Advising deadline</th><th>Swap deadline</th><th>Actions</th></tr></thead><tbody>{resource.data.items.map(term => <tr key={term._id}><td><strong>{term.name}</strong><span className="cell-subtitle">{term.academicYear} · {term.season}</span>{term.isCurrent && <span className="badge">Current</span>}</td><td>{displayDate(term.termStartDate)}<span className="cell-subtitle">to {displayDate(term.termEndDate)}</span></td><td>{displayDate(term.teachingStartDate)}<span className="cell-subtitle">to {displayDate(term.teachingEndDate)}</span></td><td>{displayDeadline(term.advisingDeadline)}<span className={'cell-subtitle ' + (new Date(term.advisingDeadline) < new Date() ? 'closed' : '')}>{new Date(term.advisingDeadline) < new Date() ? 'Closed' : 'Open'}</span></td><td>{displayDeadline(term.normalStudentSwapDeadline)}<span className="cell-subtitle">{new Date(term.normalStudentSwapDeadline) < new Date() ? 'Closed' : 'Open'}</span></td><td><button className="icon-button" aria-label={'Edit ' + term.name} onClick={() => setModal(term._id)}><Pencil size={17} /></button></td></tr>)}</tbody></table></div>}
      {!resource.loading && resource.data && <Pagination noun="terms" data={resource.data} page={query.page} onPage={page => setQuery(q => ({ ...q, page }))} />}
    </section><p className="page-note">Deadline times are displayed in {Intl.DateTimeFormat().resolvedOptions().timeZone}.</p>
    {modal === 'create' && <CreateTermModal onClose={() => setModal(null)} onSuccess={success} />}
    {modal && modal !== 'create' && <RecordModal key={modal} id={modal} loader={getTerm} onClose={() => setModal(null)}>{term => <EditTermModal term={term} onClose={() => setModal(null)} onSuccess={success} />}</RecordModal>}
  </>;
}
