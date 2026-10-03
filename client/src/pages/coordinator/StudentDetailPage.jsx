import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { getStudentDetail } from '../../api/studentDetailApi';
import { errorMessage } from '../../api/errorMessage';
import StudentDetailHeader from '../../components/coordinator/StudentDetailHeader';
import AssignAdvisorModal from '../../components/coordinator/AssignAdvisorModal';

const fmt = (d) => (d ? new Date(d).toLocaleString() : '—');
const detailTheme = {
  color: '#000',
  '--text': '#000',
  '--text-h': '#182844',
  '--bg': '#fff',
  '--border': '#e5e4e7',
  '--accent': '#2663dc',
  '--accent-bg': '#eaf1ff',
  '--accent-border': '#b8cdf7',
  '--shadow': 'rgba(0,0,0,0.1) 0 10px 15px -3px, rgba(0,0,0,0.05) 0 4px 6px -2px',
};

/* Req 9 — details of the student selected from the directory search/filter results. */
export default function StudentDetailPage() {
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
      <div style={{ ...detailTheme, padding: 24 }}>
        <button type="button" className="secondary" onClick={() => navigate(-1)}>
          <ArrowLeft size={16} aria-hidden="true" />
          Back
        </button>
        <p style={{ color: '#c0392b' }}>{error}</p>
      </div>
    );
  }
  if (!data) return <div style={{ ...detailTheme, padding: 24 }}>Loading student…</div>;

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
    <div style={{ ...detailTheme, padding: 24, maxWidth: 960, margin: '0 auto', textAlign: 'left' }}>
      <button type="button" className="secondary" onClick={() => navigate(-1)} style={{ marginBottom: 16 }}>
        <ArrowLeft size={16} aria-hidden="true" />
        Back to results
      </button>

      <StudentDetailHeader
        student={student}
        canAssignAdvisor={permissions.canAssignAdvisor}
        onAssignAdvisor={() => setAssigning(true)}
      />

      <section style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 12 }}>
        {fields.map(([label, value]) => (
          <div key={label} style={{ border: '1px solid var(--border)', borderRadius: 8, padding: '10px 14px' }}>
            <small>{label}</small>
            <div style={{ color: 'var(--text-h)' }}>{value}</div>
          </div>
        ))}
      </section>

      <h2 style={{ color: 'var(--text-h)', marginTop: 28 }}>Recent activity</h2>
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
