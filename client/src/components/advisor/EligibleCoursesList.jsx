import React from 'react';

const EligibleCoursesList = ({ courses, studentId }) => {
  if (!courses || courses.length === 0) {
    return (
      <div className="eligible-courses-empty">
        No eligible courses found for this student at this time.
      </div>
    );
  }

  return (
    <div className="eligible-courses-container">
      <h3>Eligible Courses</h3>
      <div className="courses-grid">
        {courses.map((course, idx) => (
          <div key={idx} className="course-card">
            <div className="course-info">
              <span className="course-code">{course.courseCode}</span>
              <span className="course-name">{course.courseTitle}</span>
            </div>
            <div className="course-meta">
              <span>{course.creditHours} Hours</span>
            </div>
          </div>
        ))}
      </div>
      <style jsx>{`
        .eligible-courses-container {
          margin-top: 2rem;
        }
        .courses-grid {
          display: grid;
          grid-template-columns: repeat(auto-fill, minmax(250px, 1fr));
          gap: 1rem;
        }
        .course-card {
          border: 1px solid #ddd;
          border-radius: 6px;
          padding: 1rem;
          background: white;
          display: flex;
          justify-content: space-between;
          align-items: center;
          transition: transform 0.2s;
        }
        .course-card:hover {
          transform: translateY(-2px);
          box-shadow: 0 4px 6px rgba(0,0,0,0.1);
        }
        .course-info {
          display: flex;
          flex-direction: column;
        }
        .course-code {
          font-weight: bold;
          font-size: 1.1rem;
        }
        .course-name {
          font-size: 0.9rem;
          color: #666;
        }
        .course-meta {
          font-size: 0.85rem;
          color: #888;
        }
        .eligible-courses-empty {
          text-align: center;
          padding: 2rem;
          color: #666;
          border: 1px dashed #ccc;
          border-radius: 8px;
        }
      `}</style>
    </div>
  );
};

export default EligibleCoursesList;
