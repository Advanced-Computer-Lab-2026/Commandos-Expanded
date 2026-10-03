import React, { useState } from 'react';

export default function TranscriptYearViewer({ studentId, academicHistory, onYearSelect }) {
  const years = [...new Set(academicHistory.completed.map(c => c.academicYear))].sort().reverse();
  const [selectedYear, setSelectedYear] = useState(years[0] || '');

  return (
    <div className="data-card" style={{ padding: '24px', marginBottom: '24px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
        <h3 style={{ margin: 0 }}>Annual Academic Transcript</h3>
        <select
          value={selectedYear}
          onChange={(e) => {
            setSelectedYear(e.target.value);
            onYearSelect(e.target.value);
          }}
          style={{ padding: '8px', borderRadius: '4px', border: '1px solid #cbd5e1' }}
        >
          {years.map(year => <option key={year} value={year}>{year}</option>)}
          {years.length === 0 && <option value="">No records available</option>}
        </select>
      </div>

      <div style={{ backgroundColor: '#fff', padding: '16px', border: '1px solid #e2e8f0', borderRadius: '8px' }}>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '16px', fontSize: '13px', color: '#64748b' }}>
          <div><strong>Student ID:</strong> {studentId}</div>
          <div style={{ textAlign: 'right' }}><strong>Academic Year:</strong> {selectedYear}</div>
        </div>

        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr style={{ textAlign: 'left', fontSize: '12px', color: '#64748b', borderBottom: '2px solid #e2e8f0' }}>
              <th style={{ padding: '12px 8px' }}>Course Code</th>
              <th style={{ padding: '12px 8px' }}>Season</th>
              <th style={{ padding: '12px 8px' }}>Grade</th>
              <th style={{ padding: '12px 8px' }}>Credits</th>
            </tr>
          </thead>
          <tbody>
            {academicHistory.completed
              .filter(c => c.academicYear === selectedYear)
              .map((c, i) => (
                <tr key={i} style={{ borderBottom: '1px solid #f1f5f9' }}>
                  <td style={{ padding: '12px 8px', fontSize: '14px' }}>{c.courseCode}</td>
                  <td style={{ padding: '12px 8px', fontSize: '14px' }}>{c.season}</td>
                  <td style={{ padding: '12px 8px', fontSize: '14px', fontWeight: 600 }}>{c.grade}</td>
                  <td style={{ padding: '12px 8px', fontSize: '14px' }}>{c.creditHours}</td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
