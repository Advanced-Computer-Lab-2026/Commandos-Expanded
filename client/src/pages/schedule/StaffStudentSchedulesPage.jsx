import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarDays, ChevronRight } from 'lucide-react';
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

  useEffect(() => { load(1); }, [load]);

  return (
    <div className="staff-schedules-page">
      <div className="page-heading">
        <div>
          <p className="eyebrow">{user?.role === 'Administrator' ? 'ADMINISTRATION' : user?.role === 'Advisor' ? 'ADVISING' : 'COORDINATION MANAGEMENT'}</p>
          <h1>Student Schedules</h1>
          <p>View current-term schedules and weekly course meeting times.</p>
        </div>
      </div>

      {term && <div className="staff-schedules-term"><CalendarDays size={18} />
        <span>{term.name || `${term.season || ''} ${term.academicYear || ''}`}</span>
      </div>}
      {error && <div className="staff-schedules-error" role="alert">{error}<button className="text-button" onClick={() => load(page || 1)}>Retry</button></div>}
      {loading ? <div className="resource-state" role="status">Loading student schedules…</div> : !items.length && !error ? (
        <section className="data-card resource-state">No schedules are available for the current term.</section>
      ) : <>
        <div className="staff-schedules-count">Showing {items.length} of {total} schedules</div>
        <div className="staff-schedules-list">
          {items.map(item => <article className="data-card staff-schedule-card" key={item.id}>
            <div className="staff-schedule-person">
              <span className="staff-schedule-avatar">{item.student?.fullName?.slice(0, 1) || 'S'}</span>
              <div>
                <h2>{item.student?.fullName || 'Student'}</h2>
                <p>Student ID: <strong>{item.student?.studentId || '—'}</strong></p>
              </div>
            </div>
            <div className="staff-schedule-meta">
              <span className={`student-type-pill ${item.student?.studentType === 'Advising Student' ? 'advising' : ''}`}>{item.student?.studentType || 'Student'}</span>
              <span>Group: {item.studyGroup || 'See timetable'}{item.tutorialNumber && ` · Tutorial/Lab: ${item.tutorialNumber}`}</span>
              <span className={`schedule-status-pill ${item.status === 'Processed' ? 'processed' : item.status === 'Ready for Student Review' ? 'ready' : ''}`}>{item.status}</span>
            </div>
            <Link className="staff-schedule-link" to={`${base}/students/${item.student?.id}/schedule`} aria-label={`View ${item.student?.fullName || 'student'} schedule`}>
              View schedule <ChevronRight size={17} />
            </Link>
          </article>)}
        </div>
        {items.length < total && <div className="staff-schedules-more-wrap">
          <button className="primary" disabled={loadingMore} onClick={() => load(page + 1, true)}>
            {loadingMore ? 'Loading…' : 'Load More Schedules'}
          </button>
        </div>}
      </>}
    </div>
  );
}
