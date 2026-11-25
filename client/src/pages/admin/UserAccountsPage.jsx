import PortalSelect from '../../components/common/PortalSelect';
import RequestFilterToolbar from '../../components/layout/RequestFilterToolbar';
import { useEffect, useState } from 'react';
import { listUserAccounts } from '../../api/userAccountApi';
import { errorMessage } from '../../api/errorMessage';
import { useAuth } from '../../context/authSession';
import { Pagination } from '../../components/admin/ResourceState';
import AccountStatusDialog from '../../components/admin/AccountStatusDialog';
import ClickableTableRow from '../../components/common/ClickableTableRow';
import { useNavigate } from 'react-router-dom';

const ROLES = ['Normal Student', 'Advising Student', 'Advisor', 'Coordinator', 'Administrator'];
const STAFF_ROLES = ['Advisor', 'Coordinator', 'Administrator'];
const initials = name => (name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map(word => word[0].toUpperCase()).join('');
export default function UserAccountsPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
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

  function reload() { setSelected(null); setRevision(value => value + 1); }
  function saved(account) {
    setNotice(`${account.fullName}’s account is now ${account.isActive ? 'active' : 'inactive'}.`);
    reload();
  }
  const applySearch = text => setQuery(previous => ({ ...previous, search: text, page: 1 }));
  const showTable = !loading && !error && result?.items.length > 0;

  return <>
    <div className="page-heading"><div><p className="eyebrow">ACCOUNT MANAGEMENT</p><h1>User accounts</h1><p>Manage account access while preserving university records.</p></div></div>
    {notice && <p className="success-message" role="status">{notice}</p>}
    <div className="accounts-toolbar">
      <RequestFilterToolbar value={query.search} onSearch={applySearch} label="Search accounts" placeholder="Name, GUC email or student ID" filterCount={3}>
        <label>Role<PortalSelect label="Role" value={query.role} onChange={event => setQuery(previous => ({ ...previous, role: event.target.value, page: 1 }))}><option value="">All roles</option>{ROLES.map(role => <option key={role}>{role}</option>)}</PortalSelect></label>
        <label>Account status<PortalSelect label="Account status" value={query.accountStatus} onChange={event => setQuery(previous => ({ ...previous, accountStatus: event.target.value, page: 1 }))}><option value="">All statuses</option><option>Active</option><option>Inactive</option></PortalSelect></label>
      </RequestFilterToolbar>
    </div>
    <section className="data-card accounts-card">
      {loading ? <div className="resource-state" role="status">Loading accounts…</div>
        : error ? <div className="resource-state" role="alert"><p>{error}</p><button type="button" className="secondary" onClick={reload}>Retry</button></div>
        : result?.items.length === 0 ? <div className="resource-state">No accounts found. Adjust your search or filters.</div>
        : null}
      {showTable && <div className="accounts-count">Showing <strong>{result.items.length}</strong> of <strong>{result.total ?? result.items.length}</strong> accounts</div>}
      {showTable && <div className="table-scroll"><table className="accounts-table"><caption className="sr-only">University user accounts</caption><thead><tr><th>Name</th><th>GUC email</th><th>Role</th><th>Status</th><th>Action</th></tr></thead><tbody>
        {result.items.map((account, index) => {
          const isStudent = ['Normal Student', 'Advising Student'].includes(account.role);
          const Row = isStudent ? ClickableTableRow : 'tr';
          return <Row key={account._id} style={{ '--row-index': index }} {...(isStudent ? { label: `View student information for ${account.fullName}`, onOpen: () => navigate(`/admin/students/${account._id}?view=information`) } : {})}>
          <td><div className="account-name"><span className="student-link-avatar" aria-hidden="true">{initials(account.fullName)}</span><div><strong>{account.fullName}</strong>{account.studentId && <small className="account-student-id">{account.studentId}</small>}</div></div></td>
          <td className="account-email">{account.email}</td>
          <td><span className={`schedule-type-pill${STAFF_ROLES.includes(account.role) ? ' is-advising' : ''}`}>{account.role}</span></td>
          <td><span className={`account-state-pill ${account.isActive ? 'is-active' : 'is-inactive'}`}>{account.isActive ? 'Active' : 'Inactive'}</span></td>
          <td>{account._id === user._id ? <span className="help">Your account</span> : <button type="button" className={`row-action-button${account.isActive ? ' is-danger' : ''}`} aria-label={`${account.isActive ? 'Deactivate' : 'Activate'} ${account.fullName}`} onClick={() => setSelected(account)}>{account.isActive ? 'Deactivate' : 'Activate'}</button>}</td>
        </Row>; })}
      </tbody></table></div>}
      {!loading && !error && result && <Pagination noun="accounts" data={result} page={query.page} onPage={page => setQuery(previous => ({ ...previous, page }))} />}
    </section>
    {selected && <AccountStatusDialog account={selected} onClose={() => setSelected(null)} onSuccess={saved} onReload={reload} />}
  </>;
}
