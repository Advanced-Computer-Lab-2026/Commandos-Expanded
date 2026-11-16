import StatusBadge from '../../components/layout/StatusBadge';
import PortalSelect from '../../components/common/PortalSelect';
import RefreshButton from '../../components/layout/RefreshButton';
import { useEffect, useState } from 'react';
import { listUserAccounts } from '../../api/userAccountApi';
import { errorMessage } from '../../api/errorMessage';
import { useAuth } from '../../context/authSession';
import { Pagination } from '../../components/admin/ResourceState';
import AccountStatusDialog from '../../components/admin/AccountStatusDialog';

const ROLES = ['Normal Student', 'Advising Student', 'Advisor', 'Coordinator', 'Administrator'];
export default function UserAccountsPage() {
  const { user } = useAuth();
  const [query, setQuery] = useState({ search: '', role: '', accountStatus: '', page: 1, limit: 20 });
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const [loaded, setLoaded] = useState(null);
  const [selected, setSelected] = useState(null);
  const [notice, setNotice] = useState('');
  const loading = !loaded || loaded.query !== query || loaded.revision !== revision;

  useEffect(() => {
    const controller = new AbortController();
    listUserAccounts(query, controller.signal).then(data => {
      if (controller.signal.aborted) return;
      if (query.page > 1 && data.items.length === 0) {
        setQuery(previous => ({ ...previous, page: Math.max(1, Math.ceil(data.total / data.limit)) }));
        return;
      }
      setResult(data); setError(''); setLoaded({ query, revision });
    }).catch(failure => {
      if (!controller.signal.aborted) { setError(errorMessage(failure)); setLoaded({ query, revision }); }
    });
    return () => controller.abort();
  }, [query, revision]);

  function filter(key, value) { setQuery(previous => ({ ...previous, [key]: value, page: 1 })); }
  function reload() { setSelected(null); setRevision(value => value + 1); }
  function saved(account) {
    setNotice(`${account.fullName}’s account is now ${account.isActive ? 'active' : 'inactive'}.`);
    reload();
  }

  return <>
    <div className="page-heading"><div><p className="eyebrow">ACCOUNT MANAGEMENT</p><h1>User accounts</h1><p>Manage account access while preserving university records.</p></div><RefreshButton onClick={reload} /></div>
    {notice && <p className="success-message" role="status">{notice}</p>}
    <section className="data-card">
      <div className="toolbar">
        <label className="search-label">Search accounts<input type="search" maxLength={200} placeholder="Name, GUC email or student ID" value={query.search} onChange={event => filter('search', event.target.value)} /></label>
        <label>Role<PortalSelect label="Role" value={query.role} onChange={event => filter('role', event.target.value)}><option value="">All roles</option>{ROLES.map(role => <option key={role}>{role}</option>)}</PortalSelect></label>
        <label>Account status<PortalSelect label="Account status" value={query.accountStatus} onChange={event => filter('accountStatus', event.target.value)}><option value="">All statuses</option><option>Active</option><option>Inactive</option></PortalSelect></label>
      </div>
      {loading ? <div className="resource-state" role="status">Loading accounts…</div>
        : error ? <div className="resource-state" role="alert"><p>{error}</p><button type="button" className="secondary" onClick={reload}>Retry</button></div>
        : result?.items.length === 0 ? <div className="resource-state">No accounts found. Adjust your search or filters.</div>
        : <div className="table-scroll"><table><caption className="sr-only">University user accounts</caption><thead><tr><th>Name</th><th>GUC email</th><th>Role</th><th>Status</th><th>Action</th></tr></thead><tbody>
          {result?.items.map(account => <tr key={account._id}>
            <td>{account.fullName}{account.studentId && <small className="account-student-id">{account.studentId}</small>}</td>
            <td>{account.email}</td><td>{account.role}</td><td><StatusBadge>{account.isActive ? 'Active' : 'Inactive'}</StatusBadge></td>
            <td>{account._id === user._id ? <span className="help">Your account</span> : <button type="button" className={account.isActive ? 'danger' : 'secondary'} aria-label={`${account.isActive ? 'Deactivate' : 'Activate'} ${account.fullName}`} onClick={() => setSelected(account)}>{account.isActive ? 'Deactivate' : 'Activate'}</button>}</td>
          </tr>)}
        </tbody></table></div>}
      {!loading && !error && result && <Pagination noun="accounts" data={result} page={query.page} onPage={page => setQuery(previous => ({ ...previous, page }))} />}
    </section>
    {selected && <AccountStatusDialog account={selected} onClose={() => setSelected(null)} onSuccess={saved} onReload={reload} />}
  </>;
}
