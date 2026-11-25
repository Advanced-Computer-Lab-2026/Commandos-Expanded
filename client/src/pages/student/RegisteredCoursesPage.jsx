import { useEffect, useState } from 'react';
import { getMyRegisteredCourses } from '../../api/studentScheduleViewApi';
import RegisteredCoursesList from '../../components/student/RegisteredCoursesList';
import CourseSlotDetailModal from '../../components/student/CourseSlotDetailModal';
import { useAuth } from '../../context/authSession';

export default function RegisteredCoursesPage() {
  const { user } = useAuth();
  const calendarView = ['Normal Student', 'Advising Student'].includes(user?.role);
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
  return <div className="registered-courses-page">
    {result.loading && <div className="resource-state" role="status"><p>Loading your registered courses...</p></div>}
    {result.error && <div className="resource-state" role="alert"><p className="form-error">{result.error}</p><button type="button" className="secondary" onClick={reload}>Retry</button></div>}
    {data && <RegisteredCoursesList viewOnly={calendarView} courses={data.courses} totalRegisteredHours={data.totalRegisteredHours} onSelectCourse={setSelectedCourse} />}
    {selectedCourse && <CourseSlotDetailModal calendarView={calendarView} key={selectedCourse.id} course={selectedCourse} onClose={() => setSelectedCourse(null)} />}
  </div>;
}
