import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, CalendarDays } from 'lucide-react';
import StatusBadge from '../../components/layout/StatusBadge';
import PortalState from '../../components/layout/PortalState';
import PageNumbers from '../../components/common/PageNumbers';
import client from '../../api/axiosClient';
import { useAuth } from '../../context/authSession';
import './staffStudentSchedules.css';
import { openTableRow } from '../../utils/tableRowAction';

const PAGE_SIZE = 12;
const initials = name => (name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map(word => word[0].toUpperCase()).join('');

export default function StaffStudentSchedulesPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [items, setItems] = useState([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [term, setTerm] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const base = user?.role === 'Administrator' ? '/admin' : user?.role === 'Advisor' ? '/advisor' : '/coordinator';

  const load = useCallback(async (nextPage) => {
    setLoading(true);
    setError('');
    try {
      const { data } = await client.get('/student-schedule-view/all', { params: { page: nextPage, limit: PAGE_SIZE } });
      setItems(data.items);
      setPage(data.page);
      setTotal(data.total);
      setTerm(data.term);
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to load student schedules.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { let active = true; queueMicrotask(() => { if (active) load(1); }); return () => { active = false; }; }, [load]);

  return (
    <div className="staff-schedules-page">
      <div className="page-heading">
        <div>
          <p className="eyebrow">{user?.role === 'Administrator' ? 'ADMINISTRATION' : user?.role === 'Advisor' ? 'ADVISING' : 'COORDINATION MANAGEMENT'}</p>
          <h1>Student schedules</h1>
          <p>View current-term schedules and weekly course meeting times.</p>
        </div>
      </div>

      {term && <div className="staff-schedules-term">
        <CalendarDays size={15} aria-hidden="true" /><span>{term.name || `${term.season || ''} ${term.academicYear || ''}`}</span>
      </div>}
      {error && <div className="staff-schedules-error" role="alert">{error}<button className="text-button" onClick={() => load(page || 1)}>Retry</button></div>}
      {loading ? <PortalState tone="loading" title="Loading student schedules" /> : !items.length && !error ? (
        <PortalState title="No schedules available" description="Student schedules will appear here once they are created for the current term." />
      ) : <>
        <section className="data-card staff-schedules-card">
          <div className="staff-schedules-count">Showing <strong>{(page - 1) * PAGE_SIZE + 1}–{(page - 1) * PAGE_SIZE + items.length}</strong> of <strong>{total}</strong> schedules</div>
          <div className="table-scroll"><table className="portal-roster-table staff-schedules-table"><caption className="sr-only">Current-term student schedules</caption>
            <thead><tr><th>Student</th><th>Student type</th><th>Group / tutorial</th><th>Status</th></tr></thead>
            <tbody>{items.map((item, index) => <tr key={item.id} className="table-row-openable" style={{ '--row-index': index % PAGE_SIZE }} onClick={event => openTableRow(event, () => navigate(`${base}/students/${item.student?.id}/schedule`))}>
              <td><Link className="student-link" to={`${base}/students/${item.student?.id}/schedule`}><span className="student-link-avatar" aria-hidden="true">{initials(item.student?.fullName)}</span>{item.student?.fullName || 'Student'}<ArrowRight className="student-link-arrow" size={14} aria-hidden="true" /></Link><small>{item.student?.studentId || '—'}</small></td>
              <td><span className={`schedule-type-pill${/advising/i.test(item.student?.studentType || '') ? ' is-advising' : ''}`}>{item.student?.studentType || 'Student'}</span></td>
              <td>{item.studyGroup ? <span className="schedule-group-chip">Group {item.studyGroup}</span> : <span className="muted">See timetable</span>}{item.tutorialNumber && <small>Tutorial / lab {item.tutorialNumber}</small>}</td>
              <td><StatusBadge>{item.status}</StatusBadge></td>
            </tr>)}</tbody></table></div>
        </section>
        {total > PAGE_SIZE && <PageNumbers page={page} total={total} limit={PAGE_SIZE} noun="schedules" disabled={loading || !!error} onPage={load} />}
      </>}
    </div>
  );
}
