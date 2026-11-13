import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  BookOpen,
  CalendarDays,
  GraduationCap,
  LogOut,
  TriangleAlert,
} from 'lucide-react';
import { getMyStudentPortal } from '../../api/studentPortalApi';
import { useAuth } from '../../context/authSession';

const theme = {
  color: '#000',
  '--text': '#000',
  '--text-h': '#182844',
  '--bg': '#fff',
  '--border': '#e4e9f1',
};

const panelStyle = {
  background: '#fff',
  border: '1px solid #e1e7ef',
  borderRadius: 8,
  padding: 20,
};

function formatTime(slot) {
  if (!slot?.startTime || !slot?.endTime) return 'Time not set';
  return `${slot.startTime}–${slot.endTime}`;
}

export default function StudentHomePage() {
  const navigate = useNavigate();
  const { logout } = useAuth();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const controller = new AbortController();

    getMyStudentPortal(controller.signal)
      .then(setData)
      .catch(requestError => {
        if (requestError.name === 'CanceledError' || requestError.code === 'ERR_CANCELED') return;
        setError(requestError.response?.data?.message || 'Could not load your student dashboard.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, []);

  function signOut() {
    logout();
    navigate('/login', { replace: true });
  }

  if (loading) {
    return (
      <main className="student-home" style={{ ...theme, minHeight: '100svh', padding: 32, textAlign: 'left' }}>
        Loading your student dashboard…
      </main>
    );
  }

  if (error) {
    return (
      <main className="student-home" style={{ ...theme, minHeight: '100svh', padding: 32, textAlign: 'left' }}>
        <p role="alert" style={{ color: '#a93042' }}>{error}</p>
        <button type="button" onClick={signOut} style={{ marginTop: 16 }}>
          Return to sign in
        </button>
      </main>
    );
  }

  const { student, term, schedule } = data;
  const courses = schedule?.selectedCourses || [];
  const slots = schedule?.assignedSlots || [];
  const courseById = new Map(courses.map(course => [String(course.course), course]));
  const advising = student.isAdvising || student.studentType === 'Advising Student';
  const probation = student.academicStanding?.toLowerCase().includes('probation');

  return (
    <main className="student-home" style={{ ...theme, minHeight: '100svh', background: '#f6f8fc', fontFamily: '"Segoe UI", system-ui, sans-serif', textAlign: 'left' }}>
      <header style={{ background: '#fff', borderBottom: '1px solid #e4e9f1', padding: '18px 5vw', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <span style={{ background: '#2663dc', color: '#fff', padding: 9, borderRadius: 8, display: 'flex' }}>
            <GraduationCap size={22} aria-hidden="true" />
          </span>
          <div>
            <strong style={{ color: '#182844' }}>Commandos</strong>
            <div style={{ color: '#728099', fontSize: 11 }}>STUDENT WORKSPACE</div>
          </div>
        </div>
        <button type="button" onClick={signOut} style={{ display: 'inline-flex', gap: 8, alignItems: 'center', padding: '8px 12px', color: '#34445d', background: '#fff', border: '1px solid #dce3ed', borderRadius: 6, cursor: 'pointer' }}>
          <LogOut size={16} aria-hidden="true" />
          Sign out
        </button>
      </header>

      <div style={{ maxWidth: 1520, margin: '0 auto', padding: '36px clamp(20px, 4vw, 56px) 52px' }}>
        <section style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: 20, flexWrap: 'wrap', marginBottom: 24 }}>
          <div>
          <p style={{ margin: '0 0 6px', color: '#476b9b', fontSize: 11, fontWeight: 700, letterSpacing: 1.2 }}>
            STUDENT OVERVIEW
          </p>
          <h1 style={{ color: '#182844', fontSize: 30, margin: '0 0 8px' }}>
            Welcome, {student.fullName}
          </h1>
          <p style={{ color: '#53627a', margin: 0 }}>
            {student.email} · {student.studentId || 'Student'}
          </p>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {[student.studentType, student.isActive ? 'Active account' : 'Inactive account'].filter(Boolean).map(label => (
              <span key={label} style={{ padding: '6px 11px', borderRadius: 999, background: '#eaf1ff', color: '#2458b5', fontSize: 12, fontWeight: 650 }}>
                {label}
              </span>
            ))}
          </div>
        </section>

        {advising && (
          <section style={{ ...panelStyle, display: 'flex', gap: 12, alignItems: 'flex-start', borderColor: '#dfe9fc', background: '#edf4ff', marginBottom: 20 }}>
            <TriangleAlert size={20} color="#345b91" aria-hidden="true" />
            <div>
              <strong style={{ color: '#182844' }}>
                {probation ? 'Academic advising support' : 'Your advising plan'}
              </strong>
              <p style={{ color: '#53627a', margin: '4px 0 0' }}>
                {student.advisingReasons?.length
                  ? student.advisingReasons.join(' · ')
                  : 'Review your current plan and follow up with your assigned advisor.'}
              </p>
            </div>
          </section>
        )}

        <section style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 12, marginBottom: 24 }}>
          {[
            ['Academic standing', student.academicStanding || '—'],
            ['Advisor', student.advisor?.fullName || 'Not assigned'],
            ['Workflow', student.workflowStatus || '—'],
            ['Registered hours', schedule?.totalRegisteredHours ?? '—'],
          ].map(([label, value]) => (
            <div key={label} style={panelStyle}>
              <small style={{ color: '#728099' }}>{label}</small>
              <strong style={{ display: 'block', marginTop: 6, color: '#182844' }}>{value}</strong>
            </div>
          ))}
        </section>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 540px), 1fr))', gap: 18, alignItems: 'start' }}>
        <aside style={{ display: 'grid', gap: 16, alignContent: 'start' }}>
        <section style={panelStyle}>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 16 }}>
            <CalendarDays size={19} color="#2663dc" aria-hidden="true" />
            <h2 style={{ color: '#182844', fontSize: 18, margin: 0 }}>
              {term ? `${term.name} · ${term.academicYear}` : 'Current schedule'}
            </h2>
          </div>

          {schedule ? (
            <>
              <p style={{ color: '#53627a', margin: '0 0 14px' }}>
                {schedule.studyGroup || 'Study group not assigned'}
                {schedule.status ? ` · ${schedule.status}` : ''}
                {schedule.totalRegisteredHours != null ? ` · ${schedule.totalRegisteredHours} registered hours` : ''}
              </p>
              {courses.length > 0 ? (
                <div className="table-scroll" style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', color: '#000', textAlign: 'left' }}>
                    <thead>
                      <tr>
                        <th style={{ padding: 10, borderBottom: '1px solid #e4e9f1' }}>Course</th>
                        <th style={{ padding: 10, borderBottom: '1px solid #e4e9f1' }}>Name</th>
                        <th style={{ padding: 10, borderBottom: '1px solid #e4e9f1' }}>Hours</th>
                      </tr>
                    </thead>
                    <tbody>
                      {courses.map((course, index) => (
                        <tr key={`${course.courseCode || course.courseName}-${index}`}>
                          <td style={{ padding: 10, borderBottom: '1px solid #eef1f6' }}>{course.courseCode || '—'}</td>
                          <td style={{ padding: 10, borderBottom: '1px solid #eef1f6' }}>{course.courseName || '—'}</td>
                          <td style={{ padding: 10, borderBottom: '1px solid #eef1f6' }}>{course.creditHours ?? '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p style={{ color: '#53627a', margin: 0 }}>No courses are listed in this schedule yet.</p>
              )}
              {slots.length > 0 && (
                <div style={{ marginTop: 22 }}>
                  <h3 style={{ color: '#182844', fontSize: 14, margin: '0 0 10px' }}>Meeting times</h3>
                  <div className="table-scroll" style={{ overflowX: 'auto' }}>
                    <table style={{ width: '100%', minWidth: 520, borderCollapse: 'collapse', color: '#000', textAlign: 'left' }}>
                      <thead>
                        <tr>
                          {['Day', 'Time', 'Course', 'Session', 'Room'].map(label => (
                            <th key={label} style={{ padding: 10, borderBottom: '1px solid #e4e9f1', color: '#607089', fontSize: 11, textTransform: 'uppercase' }}>{label}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {slots.map((slot, index) => (
                          <tr key={String(slot.slotId || index)}>
                            <td style={{ padding: 10, borderBottom: '1px solid #eef1f6' }}>{slot.day || '—'}</td>
                            <td style={{ padding: 10, borderBottom: '1px solid #eef1f6', whiteSpace: 'nowrap' }}>{formatTime(slot)}</td>
                            <td style={{ padding: 10, borderBottom: '1px solid #eef1f6' }}>{courseById.get(String(slot.course))?.courseCode || '—'}</td>
                            <td style={{ padding: 10, borderBottom: '1px solid #eef1f6' }}>{slot.componentType || '—'}</td>
                            <td style={{ padding: 10, borderBottom: '1px solid #eef1f6' }}>{slot.room || '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </>
          ) : (
            <p style={{ color: '#53627a', margin: 0 }}>A schedule has not been assigned for the current term.</p>
          )}
        </section>

        <section style={panelStyle}>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 14 }}>
            <BookOpen size={19} color="#2663dc" aria-hidden="true" />
            <h2 style={{ color: '#182844', fontSize: 18, margin: 0 }}>Advisor contact</h2>
          </div>
          {student.advisor ? (
            <>
              <strong style={{ color: '#182844' }}>{student.advisor.fullName}</strong>
              <p style={{ color: '#53627a', margin: '4px 0 0' }}>{student.advisor.email}</p>
            </>
          ) : (
            <p style={{ color: '#53627a', margin: 0 }}>No advisor is currently assigned.</p>
          )}
        </section>
        <section style={{ ...panelStyle, borderLeft: '1px solid #e5b34a' }}>
          <p style={{ margin: '0 0 8px', color: '#728099', fontSize: 11, fontWeight: 700, letterSpacing: 1 }}>NEXT STEP</p>
          <h3 style={{ color: '#182844', fontSize: 16, margin: '0 0 6px' }}>
            {student.blockingStep || 'No action pending'}
          </h3>
          <p style={{ color: '#53627a', margin: 0, lineHeight: 1.5 }}>
            {student.blockingStep
              ? 'Follow up with your assigned advisor about this item.'
              : 'There is no specific advising action waiting on you right now.'}
          </p>
        </section>
        </aside>
        </div>
      </div>
    </main>
  );
}
