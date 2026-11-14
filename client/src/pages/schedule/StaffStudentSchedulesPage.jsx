import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import StatusBadge from '../../components/layout/StatusBadge';
import PortalState from '../../components/layout/PortalState';
import RefreshButton from '../../components/layout/RefreshButton';
import client from '../../api/axiosClient';
import { useAuth } from '../../context/authSession';
import './staffStudentSchedules.css';

const PAGE_SIZE = 12;

export default function StaffStudentSchedulesPage() {
  const { user } = useAuth();
  const [items, setItems] = useState([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [term, setTerm] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const base = user?.role === 'Administrator' ? '/admin' : user?.role === 'Advisor' ? '/advisor' : '/coordinator';

  const load = useCallback(async (nextPage, append = false) => {
    append ? setLoadingMore(true) : setLoading(true);
    setError('');
    try {
      const { data } = await client.get('/student-schedule-view/all', { params: { page: nextPage, limit: PAGE_SIZE } });
      setItems(current => append ? [...current, ...data.items] : data.items);
      setPage(data.page);
      setTotal(data.total);
      setTerm(data.term);
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to load student schedules.');
    } finally {
      setLoading(false);
      setLoadingMore(false);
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
        </div><RefreshButton onClick={() => load(1)} disabled={loading || loadingMore} />
      </div>

      {term && <div className="staff-schedules-term">
        <span>{term.name || `${term.season || ''} ${term.academicYear || ''}`}</span>
      </div>}
      {error && <div className="staff-schedules-error" role="alert">{error}<button className="text-button" onClick={() => load(page || 1)}>Retry</button></div>}
      {loading ? <PortalState tone="loading" title="Loading student schedules" /> : !items.length && !error ? (
        <PortalState title="No schedules available" description="Student schedules will appear here once they are created for the current term." />
      ) : <>
        <div className="staff-schedules-count">Showing {items.length} of {total} schedules</div>
        <div className="table-scroll"><table className="portal-roster-table"><caption className="sr-only">Current-term student schedules</caption>
          <thead><tr><th>Student</th><th>Student type</th><th>Group / tutorial</th><th>Status</th><th>Action</th></tr></thead>
          <tbody>{items.map(item => <tr key={item.id}>
            <td><Link to={`${base}/students/${item.student?.id}/schedule`}>{item.student?.fullName || 'Student'}</Link><small>{item.student?.studentId || '—'}</small></td>
            <td>{item.student?.studentType || 'Student'}</td>
            <td>{item.studyGroup ? `Group ${item.studyGroup}` : 'See timetable'}{item.tutorialNumber && <small>Tutorial / lab {item.tutorialNumber}</small>}</td>
            <td><StatusBadge>{item.status}</StatusBadge></td>
            <td><Link className="table-action-button" to={`${base}/students/${item.student?.id}/schedule`} aria-label={`View ${item.student?.fullName || 'student'} schedule`}>View schedule <ArrowRight size={15} aria-hidden="true" /></Link></td>
          </tr>)}</tbody></table></div>
        {items.length < total && <div className="staff-schedules-more-wrap">
          <button className="text-button" disabled={loadingMore} onClick={() => load(page + 1, true)}>
            {loadingMore ? 'Loading…' : 'Load more schedules'}
          </button>
        </div>}
      </>}
    </div>
  );
}
