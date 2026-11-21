import { useState } from 'react';
import SearchAndFilterBar from '../layout/SearchAndFilterBar';
import ToolbarSearch from '../layout/ToolbarSearch';
import MultiFilterSelect from '../common/MultiFilterSelect';
import TableDetailRow from '../layout/TableDetailRow';
import PortalState from '../layout/PortalState';
import { formatDateTime } from '../../utils/presentation';

export default function StudentActivityPanel({ items = [] }) {
  const [text, setText] = useState('');
  const [search, setSearch] = useState('');
  const [roles, setRoles] = useState([]);
  const options = [...new Set(items.map(item => item.staffRole).filter(Boolean))].map(value => ({ value, label: value }));
  const filtered = items.filter(item => (!roles.length || roles.includes(item.staffRole)) && [item.action, item.staffFullName, item.staffRole].some(value => String(value || '').toLowerCase().includes(search.toLowerCase())));
  const clear = () => { setText(''); setSearch(''); setRoles([]); };
  return <div className="student-activity-panel">
    <SearchAndFilterBar filterCount={roles.length ? 1 : 0} onClear={clear} search={<ToolbarSearch value={text} onChange={setText} onSearch={setSearch} label="Search activity history" placeholder="Search actions or staff members" />}>
      <MultiFilterSelect label="Staff role" value={roles} options={options} onChange={setRoles} />
    </SearchAndFilterBar>
    {!filtered.length ? <PortalState tone={items.length ? 'filtered' : 'empty'} title={items.length ? 'No matching activity' : 'No activity recorded'} description={items.length ? 'Try another action or staff member, or clear the filters.' : 'Recorded student activity will appear here.'} actionLabel={items.length ? 'Clear filters' : undefined} onAction={items.length ? clear : undefined} /> : <div className="table-scroll"><table><thead><tr><th>Action</th><th>Staff member</th><th>Role</th><th>Date (Cairo)</th></tr></thead><tbody>{filtered.map(item => <TableDetailRow key={item._id}><td>{item.action}</td><td>{item.staffFullName || 'Not recorded'}</td><td>{item.staffRole || 'Not recorded'}</td><td>{formatDateTime(item.actionDate)}</td></TableDetailRow>)}</tbody></table></div>}
  </div>;
}
