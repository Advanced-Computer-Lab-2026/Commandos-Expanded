import TableDetailRow from '../layout/TableDetailRow';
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
        <div style={{ padding: '12px', backgroundColor: 'white' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ textAlign: 'left', fontSize: '12px', color: '#64748b', borderBottom: '1px solid #e2e8f0' }}>
                <th style={{ padding: '8px' }}>Course Code</th>
                <th style={{ padding: '8px' }}>Season</th>
                <th style={{ padding: '8px' }}>Credits</th>
                <th style={{ padding: '8px' }}>Prerequisites</th>
                <th style={{ padding: '8px' }}>Grade</th>
              </tr>
            </thead>
            <tbody style={{ fontSize: '14px' }}>
              {courses.map((c, i) => (
                <TableDetailRow key={i} style={{ borderBottom: '1px solid #f1f5f9' }}>
                  <td style={{ padding: '8px' }}>{c.courseCode}</td>
                  <td style={{ padding: '8px' }}>{c.season || '—'}</td>
                  <td style={{ padding: '8px' }}>{c.creditHours || '—'}</td>
                  <td style={{ padding: '8px', color: '#64748b', fontSize: '12px' }}>{c.prerequisites || 'None'}</td>
                  <td style={{ padding: '8px', fontWeight: 600 }}>{c.grade}</td>
                </TableDetailRow>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
