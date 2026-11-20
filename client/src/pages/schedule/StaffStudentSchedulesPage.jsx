import ClickableRow from '../../components/layout/ClickableRow';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, CalendarDays, ChevronDown } from 'lucide-react';
import StatusBadge from '../../components/layout/StatusBadge';
import PortalState from '../../components/layout/PortalState';
import RefreshButton from '../../components/layout/RefreshButton';
import client from '../../api/axiosClient';
import { useAuth } from '../../context/authSession';
import './staffStudentSchedules.css';

const PAGE_SIZE = 12;
const initials = name => (name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map(word => word[0].toUpperCase()).join('');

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
        <CalendarDays size={15} aria-hidden="true" /><span>{term.name || `${term.season || ''} ${term.academicYear || ''}`}</span>
      </div>}
      {error && <div className="staff-schedules-error" role="alert">{error}<button className="text-button" onClick={() => load(page || 1)}>Retry</button></div>}
      {loading ? <PortalState tone="loading" title="Loading student schedules" /> : !items.length && !error ? (
        <PortalState title="No schedules available" description="Student schedules will appear here once they are created for the current term." />
      ) : <>
        <section className="data-card staff-schedules-card">
          <div className="staff-schedules-count">Showing <strong>{items.length}</strong> of <strong>{total}</strong> schedules</div>
          <div className="table-scroll"><table className="portal-roster-table staff-schedules-table"><caption className="sr-only">Current-term student schedules</caption>
            <thead><tr><th>Student</th><th>Student type</th><th>Group / tutorial</th><th>Status</th><th>Action</th></tr></thead>
            <tbody>{items.map((item, index) => <ClickableRow key={item.id} to={`${base}/students/${item.student?.id}/schedule`} label={`Open schedule for ${item.student?.fullName || "student"}`} style={{ '--row-index': index % PAGE_SIZE }}>
              <td><Link className="student-link" to={`${base}/students/${item.student?.id}/schedule`}><span className="student-link-avatar" aria-hidden="true">{initials(item.student?.fullName)}</span>{item.student?.fullName || 'Student'}<ArrowRight className="student-link-arrow" size={14} aria-hidden="true" /></Link><small>{item.student?.studentId || '—'}</small></td>
              <td><span className={`schedule-type-pill${/advising/i.test(item.student?.studentType || '') ? ' is-advising' : ''}`}>{item.student?.studentType || 'Student'}</span></td>
              <td>{item.studyGroup ? <span className="schedule-group-chip">Group {item.studyGroup}</span> : <span className="muted">See timetable</span>}{item.tutorialNumber && <small>Tutorial / lab {item.tutorialNumber}</small>}</td>
              <td><StatusBadge>{item.status}</StatusBadge></td>
              <td><span className="row-chevron" aria-hidden="true">&rsaquo;</span></td>
            </ClickableRow>)}</tbody></table></div>
        </section>
        {items.length < total && <div className="staff-schedules-more-wrap">
          <button type="button" className="staff-schedules-more" disabled={loadingMore} onClick={() => load(page + 1, true)}>
            <ChevronDown size={16} aria-hidden="true" />{loadingMore ? 'Loading…' : 'Load more schedules'}
          </button>
          <span className="staff-schedules-more-hint">{total - items.length} more {total - items.length === 1 ? 'schedule' : 'schedules'} to show</span>
        </div>}
      </>}
    </div>
  );
}
