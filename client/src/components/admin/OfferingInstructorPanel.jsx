import PortalState from '../layout/PortalState';
import { useEffect, useState } from 'react';
import { Plus, Search, Trash2 } from 'lucide-react';
import client from '../../api/axiosClient';
import PageNumbers from '../common/PageNumbers';

const instructorId = instructor => String(instructor._id || instructor.id || instructor);
const instructorName = instructor => instructor.fullName || instructor.name || 'Unnamed instructor';

export default function OfferingInstructorPanel({ selected, slots = [], onChange, onRemoveRequest }) {
  const [query, setQuery] = useState('');
  const [revision, setRevision] = useState(0);
  const [page, setPage] = useState(1);
  const [result, setResult] = useState({ query:null, page:null, items:[], total:0, limit:20, loading:true, error:'' });
  const search = query.trim();

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setResult(previous => ({ ...previous, query:search, page, loading:true, error:'' }));
      try {
        const { data } = await client.get('/users/instructors', { params:{ search, page, limit:20 }, signal:controller.signal });
        if (!controller.signal.aborted && data.total !== undefined && page > Math.max(1, Math.ceil(data.total / (data.limit || 20)))) {
          setPage(Math.max(1, Math.ceil(data.total / (data.limit || 20)))); return;
        }
        if (!controller.signal.aborted) setResult({ query:search, page, items:data.items || [], total:data.total ?? data.items?.length ?? 0, limit:data.limit || 20, loading:false, error:'' });
      } catch (failure) {
        if (!controller.signal.aborted) setResult({ query:search, page, items:[], total:0, limit:20, loading:false, error:failure.response?.data?.message || 'Instructors could not be loaded.' });
      }
    }, search ? 250 : 0);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [search, page, revision]);

  const loading = result.loading || result.query !== search || result.page !== page;
  const selectedIds = new Set(selected.map(instructorId));
  function add(instructor) {
    if (!selectedIds.has(instructorId(instructor))) onChange([...selected, instructor]);
  }
  function remove(instructor) {
    if (onRemoveRequest) onRemoveRequest(instructorId(instructor), instructor);
    else onChange(selected.filter(item => instructorId(item) !== instructorId(instructor)));
  }

  return <section className="offering-instructors" aria-label="Manage offering instructors">
    <div className="offering-instructors-heading"><h2>Instructors <span className="offering-instructor-count">{selected.length} assigned</span></h2></div>
    <label className="offering-instructor-search"><Search size={18} aria-hidden="true" /><span className="sr-only">Search instructors</span><input type="search" value={query} onChange={event => { setQuery(event.target.value); setPage(1); }} placeholder="Search instructor name or email" /></label>
    {loading ? <p role="status" className="offering-instructor-message">Searching instructors...</p> : result.error ? <div role="alert" className="offering-instructor-message"><p className="form-error">{result.error}</p><button type="button" className="secondary" onClick={() => setRevision(value => value + 1)}>Retry</button></div> : <>
      {result.items.length ? <div className="table-scroll"><table className="offering-instructor-table offering-instructor-directory-table">
        <caption className="sr-only">All instructors and their assignment to this offering</caption>
        <thead><tr><th>Instructor</th><th>GUC email</th><th>Role</th><th>Assigned slots</th><th>Action</th></tr></thead>
        <tbody>{result.items.map(instructor => {
          const assigned = selectedIds.has(instructorId(instructor));
          const count = slots.filter(slot => slot.instructor?.trim() === instructorName(instructor).trim()).length;
          return <tr key={instructorId(instructor)} className={assigned ? 'offering-instructor-row-assigned' : undefined}>
            <td data-label="Instructor"><strong>{instructorName(instructor)}</strong>{assigned && <span className="offering-instructor-assignment">Assigned</span>}</td>
            <td data-label="GUC email">{instructor.email || 'Not recorded'}</td>
            <td data-label="Role"><span className="offering-instructor-role">{instructor.role || 'Instructor'}</span></td>
            <td data-label="Assigned slots">{count}</td>
            <td data-label="Action"><button type="button" className={`secondary${assigned ? ' offering-instructor-remove' : ''}`} disabled={assigned && count > 0} aria-label={`${assigned ? 'Remove' : 'Add'} ${instructorName(instructor)}`} aria-describedby={assigned && count ? `instructor-${instructorId(instructor)}-removal` : undefined} onClick={() => assigned ? remove(instructor) : add(instructor)}>{assigned ? <Trash2 size={16} aria-hidden="true" /> : <Plus size={16} aria-hidden="true" />}{assigned ? 'Remove' : 'Add'}</button>
              {assigned && count > 0 && <span className="offering-instructor-removal-note" id={`instructor-${instructorId(instructor)}-removal`}>Reassign {count === 1 ? 'this slot' : 'these slots'} before removing.</span>}
            </td>
          </tr>;
        })}</tbody>
      </table></div> : <PortalState compact tone={search ? 'filtered' : 'empty'} title={search ? 'No matching instructors' : 'No instructors available'} description={search ? 'Try another name or email.' : undefined} />}
      <PageNumbers page={page} total={result.total} limit={result.limit} noun="instructors" onPage={setPage} />
    </>}
  </section>;
}
