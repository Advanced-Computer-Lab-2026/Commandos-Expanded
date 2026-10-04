import React, { useEffect, useState } from 'react';
import { getEligibleSwaps } from '../../api/viewStudentScheduleApi';
import TimetableGrid from '../../components/schedule/TimetableGrid';

const SwapSchedulesPage = () => {
  const [eligibleGroups, setEligibleGroups] = useState([]);
  const [selectedSchedule, setSelectedSchedule] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    getEligibleSwaps()
      .then(data => {
        setEligibleGroups(data);
        setLoading(false);
      })
      .catch(err => {
        setError(err.response?.data?.message || "Failed to load eligible swaps");
        setLoading(false);
      });
  }, []);

  if (loading) return <div className="resource-state">Searching for eligible groups...</div>;
  if (error) return <div className="resource-state" style={{ color: 'red' }}>{error}</div>;

  return (
    <div className="page-container" style={{ padding: '24px', display: 'flex', gap: '24px' }}>
      <div style={{ width: '300px', borderRight: '1px solid #ddd', paddingRight: '20px' }}>
        <h2 style={{ fontSize: '20px', fontWeight: 700, marginBottom: '16px' }}>Eligible Groups</h2>
        {eligibleGroups.length === 0 ? (
          <p>No groups found with matching subjects.</p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {eligibleGroups.map((group, idx) => (
              <button
                key={idx}
                onClick={() => setSelectedSchedule(group)}
                className={`p-3 text-left rounded border transition-all ${selectedSchedule === group ? 'bg-blue-50 border-blue-500' : 'bg-white hover:bg-gray-50'}`}
                style={{ cursor: 'pointer', fontSize: '14px', fontWeight: 500 }}
              >
                Group {group.studyGroup || idx + 1}
              </button>
            ))}
          </div>
        )}
      </div>

      <div style={{ flex: 1 }}>
        {selectedSchedule ? (
          <div>
            <h2 style={{ fontSize: '20px', fontWeight: 700, marginBottom: '16px' }}>
              Schedule for Group {selectedSchedule.studyGroup || 'Unknown'}
            </h2>
            <TimetableGrid slots={selectedSchedule.assignedSlots} />
          </div>
        ) : (
          <div className="resource-state" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '300px' }}>
            Select a group from the list to view their schedule.
          </div>
        )}
      </div>
    </div>
  );
};

export default SwapSchedulesPage;
