import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { getStudentDetail } from '../../api/studentDetailApi';
import { errorMessage } from '../../api/errorMessage';
import StudentDetailHeader from '../../components/coordinator/StudentDetailHeader';
import AssignAdvisorModal from '../../components/coordinator/AssignAdvisorModal';

const fmt = (d) => (d ? new Date(d).toLocaleString() : '—');

/* Req 9 — details of the student selected from the directory search/filter results. */
export default function StudentDetailPage({ basePath = '/coordinator/students' }) {
  const { id } = useParams();
  const navigate = useNavigate();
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
      <div className="resource-state">
        <button type="button" className="secondary" onClick={() => navigate(basePath)}>
          <ArrowLeft size={16} aria-hidden="true" />
          Back
        </button>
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
      <button type="button" className="secondary" onClick={() => navigate(basePath)} style={{ marginBottom: 16 }}>
        <ArrowLeft size={16} aria-hidden="true" />
        Back to results
      </button>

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
