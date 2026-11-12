import RefreshButton from '../../components/layout/RefreshButton';
import { useEffect, useState } from 'react';
import { ReturnLink } from '../../components/layout/PageHeader';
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
  return <div className="registered-courses-page">
    <ReturnLink to="/student/dashboard">Return to overview</ReturnLink>
    <div className="page-heading">
      <div><p className="eyebrow">STUDENT WORKSPACE</p><h1>My registered courses</h1><p>Review your credit hours and assigned lecture, tutorial and lab details.</p></div>
      <div className="portal-page-actions"><RefreshButton disabled={result.loading} onClick={reload} /></div>
    </div>
    <PrintScheduleButton canExport={!result.loading && !result.error && data?.canExport === true} unavailableReason={exportUnavailableReason} />
    {result.loading && <div className="resource-state" role="status"><p>Loading your registered courses...</p></div>}
    {result.error && <div className="resource-state" role="alert"><p className="form-error">{result.error}</p><button type="button" className="secondary" onClick={reload}>Retry</button></div>}
    {data && <>
      <div className="info-strip" style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 16 }}>
        <div><strong>{data.term?.name || 'No current academic term'}</strong><p>{data.schedule ? `Status: ${data.schedule.status}${data.schedule.studyGroup ? ` | Group: ${data.schedule.studyGroup}` : ''}${data.schedule.tutorialNumber ? ` | Tutorial: ${data.schedule.tutorialNumber}` : ''}` : 'No schedule is assigned for the current term.'}</p></div>
      </div>
      <div className="portal-summary-strip"><span>Registered courses<strong>{data.courses.length}</strong></span><span>Total credit hours<strong>{data.totalRegisteredHours}</strong></span></div>
      <RegisteredCoursesList courses={data.courses} totalRegisteredHours={data.totalRegisteredHours} onSelectCourse={setSelectedCourse} />
    </>}
    {selectedCourse && <CourseSlotDetailModal key={selectedCourse.id} course={selectedCourse} onClose={() => setSelectedCourse(null)} />}
  </div>;
}
