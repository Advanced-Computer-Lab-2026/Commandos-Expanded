import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { getMyRegisteredCourses } from '../../api/studentScheduleViewApi';
import RegisteredCoursesList from '../../components/student/RegisteredCoursesList';
import CourseSlotDetailModal from '../../components/student/CourseSlotDetailModal';
import PrintScheduleButton from '../../components/student/PrintScheduleButton';

export default function RegisteredCoursesPage() {
  const [result, setResult] = useState({ data: null, loading: true, error: '' });
  const [reloadKey, setReloadKey] = useState(0);
  const [selectedCourse, setSelectedCourse] = useState(null);

  useEffect(() => {
    const controller = new AbortController();
    getMyRegisteredCourses(controller.signal)
      .then(data => { if (!controller.signal.aborted) setResult({ data, loading: false, error: '' }); })
      .catch(error => {
        if (!controller.signal.aborted) setResult({ data: null, loading: false, error: error.response?.data?.message || 'Could not load your registered courses.' });
      });
    return () => controller.abort();
  }, [reloadKey]);

  function reload() {
    setSelectedCourse(null);
    setResult({ data: null, loading: true, error: '' });
    setReloadKey(key => key + 1);
  }

  const data = result.data;
  const exportUnavailableReason = result.loading
    ? 'Checking whether your schedule is processed...'
    : result.error
      ? 'Your schedule could not be loaded. Retry below to check whether download and print are available.'
      : !data?.term
        ? 'No current academic term is configured. Download and print will be available after a schedule is assigned and processed.'
        : !data.schedule
          ? 'No schedule is assigned for this term. Download and print will be available after your schedule is processed.'
          : `Your schedule is ${data.schedule.status}. Download and print are available after it is processed.`;
  return <div>
    <div className="page-heading">
      <div><p className="eyebrow">STUDENT WORKSPACE</p><h1>My registered courses</h1><p>Review your credit hours and assigned lecture, tutorial and lab details.</p></div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}><Link className="secondary" to="/student/dashboard" style={{ textDecoration: 'none' }}>Dashboard</Link><button type="button" className="secondary" disabled={result.loading} onClick={reload}>Refresh</button></div>
    </div>
    <section id="schedule-export" aria-labelledby="schedule-export-heading" className="data-card" style={{ padding: 20, marginBottom: 24 }}>
      <h2 id="schedule-export-heading">Download or print schedule</h2>
      <p style={{ marginBottom: 16 }}>Export your processed schedule with registered courses, credit hours and assigned lecture, tutorial and lab details.</p>
      <PrintScheduleButton canExport={!result.loading && !result.error && data?.canExport === true} unavailableReason={exportUnavailableReason} />
    </section>
    {result.loading && <div className="resource-state" role="status"><p>Loading your registered courses...</p></div>}
    {result.error && <div className="resource-state" role="alert"><p className="form-error">{result.error}</p><button type="button" className="secondary" onClick={reload}>Retry</button></div>}
    {data && <>
      <div className="info-strip" style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 16 }}>
        <div><strong>{data.term?.name || 'No current academic term'}</strong><p>{data.schedule ? `Status: ${data.schedule.status}${data.schedule.studyGroup ? ` | Group: ${data.schedule.studyGroup}` : ''}` : 'No schedule is assigned for the current term.'}</p></div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 16, marginBottom: 24 }}>
        <div className="data-card" style={{ padding: 20 }}><p>Registered courses</p><strong style={{ fontSize: 26 }}>{data.courses.length}</strong></div>
        <div className="data-card" style={{ padding: 20 }}><p>Total registered credit hours</p><strong style={{ fontSize: 26 }}>{data.totalRegisteredHours}</strong></div>
      </div>
      <RegisteredCoursesList courses={data.courses} totalRegisteredHours={data.totalRegisteredHours} onSelectCourse={setSelectedCourse} />
    </>}
    {selectedCourse && <CourseSlotDetailModal key={selectedCourse.id} course={selectedCourse} onClose={() => setSelectedCourse(null)} />}
  </div>;
}
