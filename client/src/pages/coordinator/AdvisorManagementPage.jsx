import TableDetailRow from '../../components/layout/TableDetailRow';
import { useEffect, useState } from 'react';
import { listAdvisors } from '../../api/advisorManagementApi';
import { errorMessage } from '../../api/errorMessage';
import AddAdvisorModal from '../../components/coordinator/AddAdvisorModal';
import RemoveAdvisorDialog from '../../components/coordinator/RemoveAdvisorDialog';
import AdvisorResultDialog from '../../components/coordinator/AdvisorResultDialog';
import ToolbarSearch from '../../components/layout/ToolbarSearch';
import SearchAndFilterBar from '../../components/layout/SearchAndFilterBar';
import MultiFilterSelect from '../../components/common/MultiFilterSelect';
import { Plus, Trash2, UserRoundPlus } from 'lucide-react';

const cell = {};

/* Req 11, 12 — advisors in the advising system, with add and remove actions. */
export default function AdvisorManagementPage() {
  const [advisors, setAdvisors] = useState(null);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);
  const [adding, setAdding] = useState(null);
  const [removing, setRemoving] = useState(null);
  const [searchText, setSearchText] = useState('');
  const [search, setSearch] = useState('');
  const [roster, setRoster] = useState([]);

  const [reloadKey, setReloadKey] = useState(0);
  const reload = () => setReloadKey((k) => k + 1);

  useEffect(() => {
    let cancelled = false;
    listAdvisors()
      .then((result) => {
        if (cancelled) return;
        setAdvisors(result);
        setError('');
      })
      .catch((err) => {
        if (!cancelled) setError(errorMessage(err, 'Could not load advisors'));
      });
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  const query = search.toLowerCase();
  const visibleAdvisors = advisors?.filter(a => (!roster.length || roster.includes(a.isAdvisingActive ? 'active' : 'inactive')) && (!query || [a.fullName, a.email, a.isAdvisingActive ? 'in advising roster' : 'not in advising roster'].some(value => String(value || '').toLowerCase().includes(query))));

  return (
    <div className="advisor-directory filter-workspace">
      <div className="page-heading">
        <div><p className="eyebrow">ADVISING MANAGEMENT</p><h1>Advisor management</h1><p>Manage the advising roster and support your students.</p></div>
        <div className="portal-page-actions"><button type="button" className="primary" onClick={() => setAdding({ email: '' })}><UserRoundPlus size={17} aria-hidden="true" />Add advisor</button></div>
      </div>
      <SearchAndFilterBar filterCount={roster.length ? 1 : 0} onClear={() => setRoster([])}
        search={<ToolbarSearch value={searchText} onChange={setSearchText} onSearch={setSearch}
          label="Search advisors" placeholder="Search advisors by name or GUC email" />}>
        <MultiFilterSelect label="Roster status" value={roster} options={[{ value: 'active', label: 'In advising roster' }, { value: 'inactive', label: 'Not in advising roster' }]} onChange={setRoster} />
      </SearchAndFilterBar>

      {error && <p role="alert" className="form-error">{error} <button className="text-button" onClick={reload}>Retry</button></p>}

      <section className="data-card"><div className="table-scroll"><table>
        <caption className="sr-only">Advisors in the advising system</caption>
        <thead>
          <tr>
            <th style={cell}>Name</th>
            <th style={cell}>GUC email</th>
            <th style={cell}>Roster status</th>
            <th style={cell} />
          </tr>
        </thead>
        <tbody>
          {advisors === null && !error && <tr><td className="empty-row" colSpan={4}>Loading…</td></tr>}
          {advisors?.length === 0 && <tr><td className="empty-row" colSpan={4}>No advisor accounts found.</td></tr>}
          {advisors?.length > 0 && visibleAdvisors.length === 0 && <tr><td className="empty-row" colSpan={4}>No advisors match your search.</td></tr>}
          {visibleAdvisors?.map((a) => (
            <TableDetailRow key={a.id}>
              <td style={{ ...cell, color: 'var(--text-h)' }}>{a.fullName}</td>
              <td style={cell}>{a.email}</td>
              <td style={cell}>{a.isAdvisingActive ? 'In advising roster' : 'Not in advising roster'}</td>
              <td style={{ ...cell, textAlign: 'right' }}>
                {a.isAdvisingActive ? <button type="button" className="advisor-remove-button" aria-label={`Remove ${a.fullName} from the advising roster`} onClick={() => setRemoving(a)}><Trash2 size={15} aria-hidden="true" />Remove</button> : <button type="button" className="row-action-button" onClick={() => setAdding(a)}><Plus size={15} aria-hidden="true" />Add to roster</button>}
              </td>
            </TableDetailRow>
          ))}
        </tbody>
      </table></div></section>

      {adding && (
        <AddAdvisorModal
          initialEmail={adding.email}
          onClose={() => setAdding(null)}
          onAdded={(outcome) => {
            setAdding(null);
            setResult({ kind: 'added', ...outcome });
            reload();
          }}
        />
      )}
      {removing && (
        <RemoveAdvisorDialog
          advisor={removing}
          onClose={() => setRemoving(null)}
          onRemoved={(outcome) => {
            setRemoving(null);
            setResult({ kind: 'removed', ...outcome });
            reload();
          }}
        />
      )}
      {result && <AdvisorResultDialog {...result} onClose={() => setResult(null)} />}
    </div>
  );
}
