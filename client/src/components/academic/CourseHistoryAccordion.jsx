import React from 'react';

export default function CourseHistoryAccordion({ courses, title, color }) {
  const [isOpen, setIsOpen] = React.useState(true);

  return (
    <div style={{ marginBottom: '12px', border: '1px solid #e2e8f0', borderRadius: '8px', overflow: 'hidden' }}>
      <button
        onClick={() => setIsOpen(!isOpen)}
        style={{
          width: '100%',
          padding: '12px 16px',
          backgroundColor: color || '#f8fafc',
          border: 'none',
          cursor: 'pointer',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          fontWeight: 600,
        }}
      >
        {title}
        <span>{isOpen ? '▲' : '▼'}</span>
      </button>
      {isOpen && (
        <div className="table-scroll" style={{ padding: '12px', backgroundColor: 'white' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ textAlign: 'left', fontSize: '12px', color: '#64748b', borderBottom: '1px solid #e2e8f0' }}>
                <th>Course Code</th>
                <th>Season</th>
                <th>Credits</th>
                <th>Prerequisites</th>
                <th>Grade</th>
              </tr>
            </thead>
            <tbody style={{ fontSize: '14px' }}>
              {courses.map((c, i) => (
                <tr key={i} style={{ borderBottom: '1px solid #f1f5f9' }}>
                  <td>{c.courseCode}</td>
                  <td>{c.season || '—'}</td>
                  <td>{c.creditHours || '—'}</td>
                  <td style={{ color: '#64748b', fontSize: '12px' }}>{c.prerequisites || 'None'}</td>
                  <td style={{ fontWeight: 600 }}>{c.grade}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
