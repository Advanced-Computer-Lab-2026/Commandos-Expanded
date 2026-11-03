import { offeringMajorLabel } from '../../utils/offeringValidation';
import PublishOfferingToggle from './PublishOfferingToggle';
export default function OfferingTable({ offerings, busy, onView, onEdit, onDelete, onToggle }) {
  return (
    <section className="data-card">
      <div className="toolbar" style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap' }}>
        <span className="toolbar-label">Course Offerings</span>
      </div>
      <div className="table-scroll">
        <table className="admin-table" style={{ borderCollapse: 'collapse', width: '100%' }}>
          <thead>
            <tr>
              <th className="admin-table-th" style={{ padding: '12px', textAlign: 'center', width: '140px' }}>Course</th>
              <th className="admin-table-th" style={{ padding: '12px', textAlign: 'center' }}>Term</th>
              <th className="admin-table-th" style={{ padding: '12px', textAlign: 'center' }}>Academic Year</th>
              <th className="admin-table-th" style={{ padding: '12px', textAlign: 'center' }}>Instructors</th>
              <th className="admin-table-th" style={{ padding: '12px', textAlign: 'center' }}>Slots</th>
              <th className="admin-table-th" style={{ padding: '12px', textAlign: 'center' }}>Status</th>
              <th className="admin-table-th" style={{ padding: '12px', textAlign: 'center' }}>&nbsp;</th>
            </tr>
          </thead>
          <tbody>
            {offerings.map(offering => (
              <tr key={offering._id} style={{ borderBottom: '1px solid #e1e7ef' }}>
                <td className="admin-table-td" style={{ padding: '12px', fontWeight: 'bold' }}>
                  <strong>{offering.course?.code} · {offering.course?.name}</strong>
                </td>
                <td className="admin-table-td" style={{ padding: '12px' }}>
                  {offering.term?.name || [offering.academicYear, offering.season].join(' ')}
                </td>
                <td className="admin-table-td" style={{ padding: '12px' }}>
                  {offering.academicYear} {offering.season}
                </td>
                <td className="admin-table-td" style={{ padding: '12px' }}>
                  {(offering.assignedInstructors || []).map(instructor => instructor.fullName || instructor.name || instructor).join(', ') || 'None assigned'}
                </td>
                <td className="admin-table-td" style={{ padding: '12px', textAlign: 'center' }}>
                  {offering.slots?.length || 0}
                </td>
                <td className="admin-table-td" style={{ padding: '12px' }}>
                  <span className={offering.isPublished ? 'published' : 'unpublished'}>
                    {offering.isPublished ? 'Published' : 'Unpublished'}
                  </span>
                </td>
                <td className="admin-table-td" style={{ padding: '12px', textAlign: 'right' }}>
                  <button type="button" className="secondary" onClick={() => onView(offering)} title="View details and slots">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <rect x="3" y="3" width="7" height="7"/>
                      <rect x={15} y="3" width="7" height="7"/>
                      <rect x="3" y={15} width="7" height="7"/>
                      <rect x={15} y={15} width="7" height="7"/>
                    </svg>
                  </button>
                  <button type="button" className="secondary" disabled={busy} onClick={() => onEdit(offering)} title="Edit offering">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/>
                      <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-3 3"/>
                    </svg>
                  </button>
                  <button type="button" className="danger" disabled={busy || offering.slots?.some(slot => slot.assignedStudentCount > 0)} onClick={() => onDelete(offering)} title="Delete offering">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <line x1="18" y1="6" x2="6" y2="18"/>
                      <line x1="6" y1="6" x2="18" y2="18"/>
                    </svg>
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
