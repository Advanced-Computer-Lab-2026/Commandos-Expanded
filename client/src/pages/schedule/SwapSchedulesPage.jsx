import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { getEligibleSwaps } from '../../api/viewStudentScheduleApi';
import { useDeadline } from '../../hooks/useDeadline';
import TimetableGrid from '../../components/schedule/TimetableGrid';

const SwapSchedulesPage = () => {
  const [revision, setRevision] = useState(0);
  const [deadlineData, setDeadlineData] = useState(null);
  const closed = useDeadline(deadlineData?.term?.normalStudentSwapDeadline, deadlineData?.availability);
  const [eligibleGroups, setEligibleGroups] = useState([]);
  const [selectedSchedule, setSelectedSchedule] = useState(null);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    const refresh = () => { if (!document.hidden) setRevision(value => value + 1); };
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    const timer = setInterval(refresh, 30000);
    return () => { window.removeEventListener('focus', refresh); document.removeEventListener('visibilitychange', refresh); clearInterval(timer); };
  }, []);
  useEffect(() => {
    let cancelled = false;
    getEligibleSwaps(page)
      .then(data => {
        if (cancelled) return;
        setError(null);
        setDeadlineData(data);
        setEligibleGroups(data.items);
        setSelectedSchedule(previous => previous ? data.items.find(item => item._id === previous._id) || null : null);
        setTotal(data.total);
        setLoading(false);
      })
      .catch(err => {
        if (cancelled) return;
        setError(err.response?.data?.message || "Failed to load eligible swaps");
        setLoading(false);
      });
    return () => { cancelled = true; };
  }, [page, revision]);

  const heading = <><Link className="secondary page-return" to="/student/schedule">Back to my schedule</Link><div className="page-heading"><div><p className="eyebrow">SCHEDULE OPTIONS</p><h1>Eligible groups</h1><p>Compare group timetables before choosing your next step.</p></div></div></>;
  if (loading) return <div>{heading}<div className="resource-state state-card" role="status">Searching for eligible groups...</div></div>;
  if (error) return <div>{heading}<div className="resource-state state-card" role="alert"><h2>Groups unavailable</h2><p>{error}</p><button className="secondary" onClick={() => { setLoading(true); setRevision(value => value + 1); }}>Try again</button></div></div>;

  return (
    <div className="page-container">
      {heading}
      <div className="swap-layout">
      <section className="data-card swap-options" aria-label="Eligible groups and tutorials">
        {deadlineData && <div role="status">
          <p>Swap deadline: {new Date(deadlineData.term?.normalStudentSwapDeadline).toLocaleString()}</p>
          {closed && <p>Whole-schedule swaps are closed for this term. You can still preview group timetables.</p>}
          <p>Options have exactly your registered subjects in this term. Other tutorials in your current group are included. Selecting an option only previews its timetable; it does not change your schedule.</p>
        </div>}
        <h2 style={{ fontSize: '20px', fontWeight: 700, marginBottom: '16px' }}>Eligible Groups and Tutorials</h2>
        {eligibleGroups.length === 0 ? (
          <p>No groups found with matching subjects.</p>
        ) : (
          <div className="swap-group-list">
            {eligibleGroups.map((group) => (
              <button
                key={group._id}
                onClick={() => setSelectedSchedule(group)}
                className="secondary"
                aria-pressed={selectedSchedule === group}
              >
                Group {group.studyGroup}{group.tutorialNumber && <> · Tutorial/Lab {group.tutorialNumber}</>}
              </button>
            ))}
          </div>
        )}
        {total > 20 && <div className="swap-pagination">
          <button className="secondary" disabled={page === 1} onClick={() => { setLoading(true); setSelectedSchedule(null); setPage(page - 1); }}>Previous</button>
          <span> Page {page} </span>
          <button className="secondary" disabled={page * 20 >= total} onClick={() => { setLoading(true); setSelectedSchedule(null); setPage(page + 1); }}>Next</button>
        </div>}
      </section>

      <section className="swap-preview" aria-label="Selected group timetable" aria-live="polite">
        {selectedSchedule ? (
          <div>
            <h2 style={{ fontSize: '20px', fontWeight: 700, marginBottom: '16px' }}>
              Schedule for Group {selectedSchedule.studyGroup || 'Unknown'}{selectedSchedule.tutorialNumber && <> · Tutorial/Lab {selectedSchedule.tutorialNumber}</>}
            </h2>
            <TimetableGrid slots={selectedSchedule.assignedSlots} showDaysOff />
          </div>
        ) : (
          <div className="resource-state state-card">
            Select a group and tutorial option to view its complete weekly schedule.
          </div>
        )}
      </section>
      </div>
    </div>
  );
};

export default SwapSchedulesPage;
