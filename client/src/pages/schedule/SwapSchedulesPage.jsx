import { useEffect, useState } from 'react';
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

  if (loading) return <div className="resource-state">Searching for eligible groups...</div>;
  if (error) return <div className="resource-state" style={{ color: 'red' }}>{error}</div>;

  return (
    <div className="page-container" style={{ padding: '24px', display: 'flex', gap: '24px' }}>
      <div style={{ width: '220px', flexShrink: 0, borderRight: '1px solid #ddd', paddingRight: '20px' }}>
        {deadlineData && <div role="status">
          <p>Swap deadline: {new Date(deadlineData.term?.normalStudentSwapDeadline).toLocaleString()}</p>
          {closed && <p>Whole-schedule swaps are closed for this term. You can still preview group timetables.</p>}
          <p>Options have exactly your registered subjects in this term. Other tutorials in your current group are included. Selecting an option only previews its timetable; it does not change your schedule.</p>
        </div>}
        <h2 style={{ fontSize: '20px', fontWeight: 700, marginBottom: '16px' }}>Eligible Groups and Tutorials</h2>
        {eligibleGroups.length === 0 ? (
          <p>No groups found with matching subjects.</p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {eligibleGroups.map((group) => (
              <button
                key={group._id}
                onClick={() => setSelectedSchedule(group)}
                className="btn-secondary"
                style={{ cursor: 'pointer', fontSize: '14px', fontWeight: 500, textAlign: 'left', padding: '12px',
                  background: selectedSchedule === group ? '#eff6ff' : 'white',
                  border: `1px solid ${selectedSchedule === group ? '#3b82f6' : '#ddd'}` }}
              >
                Group {group.studyGroup}{group.tutorialNumber && <> · Tutorial/Lab {group.tutorialNumber}</>}
              </button>
            ))}
          </div>
        )}
        {total > 20 && <div>
          <button disabled={page === 1} onClick={() => { setLoading(true); setSelectedSchedule(null); setPage(page - 1); }}>Previous</button>
          <span> Page {page} </span>
          <button disabled={page * 20 >= total} onClick={() => { setLoading(true); setSelectedSchedule(null); setPage(page + 1); }}>Next</button>
        </div>}
      </div>

      <div style={{ flex: 1, minWidth: 0 }}>
        {selectedSchedule ? (
          <div>
            <h2 style={{ fontSize: '20px', fontWeight: 700, marginBottom: '16px' }}>
              Schedule for Group {selectedSchedule.studyGroup || 'Unknown'}{selectedSchedule.tutorialNumber && <> · Tutorial/Lab {selectedSchedule.tutorialNumber}</>}
            </h2>
            <TimetableGrid slots={selectedSchedule.assignedSlots} showDaysOff />
          </div>
        ) : (
          <div className="resource-state" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '300px' }}>
            Select a group and tutorial option to view its complete weekly schedule.
          </div>
        )}
      </div>
    </div>
  );
};

export default SwapSchedulesPage;
