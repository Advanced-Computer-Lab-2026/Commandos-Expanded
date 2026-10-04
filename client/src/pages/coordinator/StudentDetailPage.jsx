import { useEffect, useState } from 'react';
import { useNavigate, useParams, useLocation } from 'react-router-dom';
import { getStudentDetail } from '../../api/studentDetailApi';
import { errorMessage } from '../../api/errorMessage';
import StudentDetailHeader from '../../components/coordinator/StudentDetailHeader';
import AssignAdvisorModal from '../../components/coordinator/AssignAdvisorModal';

const fmt = (d) => (d ? new Date(d).toLocaleString() : '—');

export default function StudentDetailPage({ basePath = '/coordinator/students' }) {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();

  const handleBack = () => {
    // If we are an advisor and we are in the coordinator space,
    // navigate(-1) is safer to avoid hitting restricted coordinator lists.
    navigate(-1);
  };

  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [assigning, setAssigning] = useState(false);

  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    getStudentDetail(id)
      .then((result) => {
        if (cancelled) return;
        setData(result);
        setError('');
      })
      .catch((err) => {
        if (!cancelled) setError(errorMessage(err, 'Could not load student'));
      });
    return () => {
      cancelled = true;
    };
  }, [id, reloadKey]);

  if (error) {
    return (
      <div>
        <button type="button" className="secondary" onClick={handleBack}>← Back</button>
        <p role="alert" className="form-error">{error}</p>
      </div>
    );
  }
  if (!data) return <div className="resource-state" role="status">Loading student…</div>;

  const { student, permissions } = data;
  const fields = [
    ['Major', student.major || 'Undeclared'],
    ['Faculty', student.faculty],
    ['Current semester', student.currentSemester ?? '—'],
    ['Study group', student.studyGroup || '—'],
    ['GPA', student.gpa ?? '—'],
    ['Blocking step', student.blockingStep],
    ['Credit hour allowance', student.creditHourAllowance],
    ['Bachelor project eligible', student.bachelorProjectEligibility ? 'Yes' : 'No'],
    ['Completed courses', student.completedCoursesCount],
    ['Failed courses', student.failedCoursesCount],
    ['Advising reasons', student.advisingReasons?.length ? student.advisingReasons.join(', ') : '—'],
    ['Last update', fmt(student.lastUpdate)],
  ];

  return (
    <div className="student-details">
      <button type="button" className="secondary" onClick={handleBack}>← Back to results</button>

      <StudentDetailHeader
        student={student}
        canAssignAdvisor={permissions.canAssignAdvisor}
        onAssignAdvisor={() => setAssigning(true)}
      />

      <section className="student-facts" aria-label="Academic information">
        {fields.map(([label, value]) => (
          <div key={label} className="student-fact">
            <small>{label}</small>
            <div>{value}</div>
          </div>
        ))}
      </section>

      <section className="data-card activity-card"><h2>Recent activity</h2>
      {student.recentActivity.length === 0 ? (
        <p>No activity recorded yet.</p>
      ) : (
        <ul style={{ paddingLeft: 18 }}>
          {student.recentActivity.map((a) => (
            <li key={a._id}>
              <strong style={{ color: 'var(--text-h)' }}>{a.action}</strong> by {a.staffFullName} ({a.staffRole}) — {fmt(a.actionDate)}
            </li>
          ))}
        </ul>
      )}

      </section>
      {assigning && (
        <AssignAdvisorModal
          student={student}
          onClose={() => setAssigning(false)}
          onAssigned={() => {
            setAssigning(false);
            setReloadKey((k) => k + 1);
          }}
        />
      )}
    </div>
  );
}
