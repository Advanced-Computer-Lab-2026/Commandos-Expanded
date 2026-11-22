import StatusBadge from '../layout/StatusBadge';
import { useLocation } from 'react-router-dom';
import { UserRound, Users } from 'lucide-react';
import StudentActionGroups, { StudentAction, StudentActionGroup } from './StudentActionGroups';
const badge = {
  display: 'inline-block',
  padding: '2px 10px',
  borderRadius: 5,
  fontSize: 10,
  border: '1px solid var(--accent-border)',
  background: 'var(--accent-bg)',
  color: 'var(--text-h)',
};

/* Req 9 — summary header of the student details page. */
export default function StudentDetailHeader({ student, canAssignAdvisor, onAssignAdvisor, scheduleActions, recordActions, activityActions, additionalActions, accountAction, collapsibleInformation = false, informationTo }) {
  const isAdvising = student.studentType === 'Advising Student';
  const { state } = useLocation();

  return (
    <header className="data-card student-summary student-profile-actions-header" style={{ padding:24 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16, flexWrap: 'wrap' }}>
        <div>
          <p className="eyebrow">STUDENT DETAILS</p><h1>{student.fullName}</h1>
          {!collapsibleInformation && <p style={{ margin: '4px 0 12px' }}>{student.email} · ID {student.studentId || '—'}</p>}
          {collapsibleInformation && <span className="student-type-highlight">{student.studentType || student.role}</span>}
          {!collapsibleInformation && <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <span style={badge}>{student.studentType}</span>
            <StatusBadge>{student.workflowStatus}</StatusBadge>
            <StatusBadge>{student.accountStatus}</StatusBadge>
            <StatusBadge>{student.academicStanding}</StatusBadge>
          </div>}
        </div>
        {isAdvising && !collapsibleInformation && (
          <div style={{ minWidth: 220 }}>
            <small>Assigned advisor</small>
            {student.assignedAdvisor ? (
              <p style={{ margin: '2px 0 8px', color: 'var(--text-h)' }}>
                {student.assignedAdvisor.fullName}
                {!collapsibleInformation && <><br /><small>{student.assignedAdvisor.email}</small></>}
              </p>
            ) : (
              <p style={{ margin: '2px 0 8px' }}>No advisor assigned</p>
            )}
          </div>
        )}
      </div>
      {collapsibleInformation && <div className="student-profile-identity-row"><dl className="student-profile-identity-facts">
        <div><dt>Student ID</dt><dd>{student.studentId || '—'}</dd></div>
        <div><dt>Current semester</dt><dd>{student.currentSemester ?? '—'}</dd></div>
        <div><dt>Assigned advisor</dt><dd>{student.assignedAdvisor?.fullName || 'Unassigned'}</dd></div>
      </dl>{accountAction}</div>}
      <StudentActionGroups>
        <StudentActionGroup title="Schedule Management">{scheduleActions}</StudentActionGroup>
        {(informationTo || recordActions) && <StudentActionGroup title="Student Records">
          {informationTo && <StudentAction title="View Student Information" description="Contact details, academic standing and allowances." icon={<UserRound aria-hidden="true" />} to={informationTo} state={state} />}
          {recordActions}
        </StudentActionGroup>}
        {isAdvising && canAssignAdvisor && <StudentActionGroup title="Advisor Assignment">
          <StudentAction title={student.assignedAdvisor ? 'Reassign Advisor' : 'Assign Advisor'} description="Change the advisor while preserving student records." icon={<Users aria-hidden="true" />} onClick={onAssignAdvisor} />
        </StudentActionGroup>}
        {additionalActions}
        {activityActions && <StudentActionGroup title="Activity & History">{activityActions}</StudentActionGroup>}
      </StudentActionGroups>
    </header>
  );
}
