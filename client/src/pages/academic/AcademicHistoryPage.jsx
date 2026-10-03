import React, { useState, useEffect } from 'react';
import { useParams } from 'react-router-dom';
import { getStudentAcademicHistory } from '../../api/academicHistoryApi';
import CourseHistoryAccordion from '../../components/academic/CourseHistoryAccordion';
import TranscriptYearViewer from '../../components/academic/TranscriptYearViewer';

export default function AcademicHistoryPage() {
  const { studentId } = useParams();
  const [history, setHistory] = useState({ completed: [], failed: [], unattended: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    async function loadHistory() {
      try {
        const response = await getStudentAcademicHistory(studentId);
        setHistory(response.data);
      } catch (err) {
        setError('Failed to load academic history');
      } finally {
        setLoading(false);
      }
    }
    loadHistory();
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
            courses={history.failed.map(id => ({ courseCode: id, grade: 'F', creditHours: '—' }))}
          />
          <CourseHistoryAccordion
            title="Unattended Courses"
            color="#fffbeb"
            courses={history.unattended.map(id => ({ courseCode: id, grade: 'U', creditHours: '—' }))}
          />
        </div>
      </div>
    </div>
  );
}
