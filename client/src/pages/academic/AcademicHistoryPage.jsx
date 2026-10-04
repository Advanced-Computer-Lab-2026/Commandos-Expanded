import React, { useState, useEffect } from 'react';
import { useParams } from 'react-router-dom';
import { getStudentAcademicHistory } from '../../api/academicHistoryApi';
import { getStudentDetail } from '../../api/studentDetailApi';
import CourseHistoryAccordion from '../../components/academic/CourseHistoryAccordion';
import TranscriptYearViewer from '../../components/academic/TranscriptYearViewer';

export default function AcademicHistoryPage() {
  const { studentId } = useParams();
  const [studentData, setStudentData] = useState(null);
  const [history, setHistory] = useState({ completed: [], failed: [], unattended: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    async function loadData() {
      try {
        const [historyRes, detailRes] = await Promise.all([
          getStudentAcademicHistory(studentId),
          getStudentDetail(studentId)
        ]);

        setHistory(historyRes.data);

        // Map real API data from getStudentDetail to fulfill Req 54
        const { student } = detailRes;
        setStudentData({
          fullName: student.fullName,
          advisor: student.advisorName || 'Unassigned',
          major: student.major || 'Undeclared',
          gpa: student.gpa ?? '—',
          completedHours: student.completedCoursesCount || 0,
          currentSemester: student.currentSemester ?? '—'
        });
      } catch (err) {
        setError('Failed to load academic records');
      } finally {
        setLoading(false);
      }
    }
    loadData();
  }, [studentId]);

  if (loading) return <div className="resource-state"><p>Loading academic records...</p></div>;
  if (error) return <div className="resource-state" role="alert"><p>{error}</p></div>;

  return (
    <div style={{ padding: '24px' }}>
      <div className="page-heading">
        <div>
          <p className="eyebrow">STUDENT RECORDS</p>
          <h1>Academic History & Performance</h1>
          <p>Detailed overview of completed, failed, and unattended courses.</p>
        </div>
      </div>

      {/* Req 54: Summary Header */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '16px', marginBottom: '24px' }}>
        <div className="data-card" style={{ padding: '16px' }}>
          <small style={{ color: '#64748b', display: 'block', fontSize: '11px', fontWeight: 600 }}>ADVISOR</small>
          <div style={{ fontSize: '16px', fontWeight: 600 }}>{studentData?.advisor}</div>
        </div>
        <div className="data-card" style={{ padding: '16px' }}>
          <small style={{ color: '#64748b', display: 'block', fontSize: '11px', fontWeight: 600 }}>MAJOR</small>
          <div style={{ fontSize: '16px', fontWeight: 600 }}>{studentData?.major}</div>
        </div>
        <div className="data-card" style={{ padding: '16px' }}>
          <small style={{ color: '#64748b', display: 'block', fontSize: '11px', fontWeight: 600 }}>GPA</small>
          <div style={{ fontSize: '16px', fontWeight: 600 }}>{studentData?.gpa}</div>
        </div>
        <div className="data-card" style={{ padding: '16px' }}>
          <small style={{ color: '#64748b', display: 'block', fontSize: '11px', fontWeight: 600 }}>COMPLETED HOURS</small>
          <div style={{ fontSize: '16px', fontWeight: 600 }}>{studentData?.completedHours} / 144</div>
        </div>
        <div className="data-card" style={{ padding: '16px' }}>
          <small style={{ color: '#64748b', display: 'block', fontSize: '11px', fontWeight: 600 }}>CURRENT SEMESTER</small>
          <div style={{ fontSize: '16px', fontWeight: 600 }}>{studentData?.currentSemester}</div>
        </div>
      </div>

      <TranscriptYearViewer
        studentId={studentId}
        academicHistory={history}
        onYearSelect={(year) => console.log('Year selected:', year)}
      />

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '24px', marginTop: '24px' }}>
        <div>
          <h3 style={{ marginBottom: '16px' }}>Completed Courses</h3>
          <CourseHistoryAccordion
            title="Academic Achievement"
            color="#f0fdf4"
            courses={history.completed}
          />
        </div>
        <div>
          <h3 style={{ marginBottom: '16px' }}>Outstanding Requirements</h3>
          <CourseHistoryAccordion
            title="Failed Courses"
            color="#fef2f2"
            courses={history.failed.map(id => ({ courseCode: id, grade: 'F', creditHours: '—', prerequisites: 'N/A' }))}
          />
          <CourseHistoryAccordion
            title="Unattended Courses"
            color="#fffbeb"
            courses={history.unattended.map(id => ({ courseCode: id, grade: 'U', creditHours: '—', prerequisites: 'N/A' }))}
          />
        </div>
      </div>
    </div>
  );
}
