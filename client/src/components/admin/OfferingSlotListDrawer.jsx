import { offeringMajorLabel } from '../../utils/offeringValidation';

const INFO_CARD_STYLE = {
  background: 'white',
  borderRadius: '8px',
  padding: '16px 20px',
  marginBottom: '12px',
  boxShadow: '0 1px 3px rgba(0,0,0,0.05)',
  border: '1px solid #e1e7ef',
};

const INFO_LABEL_STYLE = {
  fontSize: '12px',
  color: '#53627a',
  textTransform: 'uppercase',
  letterSpacing: '0.5px',
  marginBottom: '8px',
  display: 'block',
};

const INFO_VALUE_STYLE = {
  fontSize: '14px',
  fontWeight: '500',
  color: '#1e293b',
};

const TABLE_HEADER_STYLE = {
  fontSize: '11px',
  textTransform: 'uppercase',
  letterSpacing: '0.5px',
  color: '#64748b',
  marginBottom: '8px',
  background: '#f8fafd',
  padding: '10px 12px',
  borderRadius: '6px 6px 0 0',
};

const TABLE_CELL_STYLE = {
  fontSize: '13px',
  padding: '8px 12px',
  borderBottom: '1px solid #e2e8f0',
  verticalAlign: 'middle',
};

const STATUS_STYLE = {
  display: 'inline-block',
  padding: '3px 8px',
  borderRadius: '12px',
  fontSize: '11px',
  fontWeight: '500',
  textTransform: 'uppercase',
  letterSpacing: '0.5px',
};

const STATUS_PUBLISHED = { background: '#10b98120', color: '#10b981' };
const STATUS_UNPUBLISHED = { background: '#ef444420', color: '#ef4444' };
import Modal from './Modal';
import { useState, useEffect } from 'react';

export default function OfferingSlotListDrawer({ offering, onClose, onRefresh, busy }) {
  const [isSmallScreen, setIsSmallScreen] = useState(window.innerWidth < 768);

  useEffect(() => {
    const handleResize = () => setIsSmallScreen(window.innerWidth < 768);
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const { academicYear, term, isPublished, eligibleMajorGroups } = offering || {};
  const statusClass = isPublished ? STATUS_PUBLISHED : STATUS_UNPUBLISHED;
  const statusText = isPublished ? 'Published' : 'Unpublished';
  const instructors = (offering.assignedInstructors || []).map(inst => inst.fullName || inst.name || inst).filter(Boolean);
  const eligibleGroups = eligibleMajorGroups?.length ? eligibleMajorGroups.map(g => offeringMajorLabel(g.major) + ' sem ' + g.semester).filter(Boolean) : [];
  // Guard: ensure offering.slots is always an array to prevent TypeError in .map() calls
  const slots = offering?.slots || [];
  return (
    <Modal
      title={offering.course?.code + ' · ' + offering.course?.name}
      subtitle='Offering details and slots'
      onClose={onClose}
    >
      {onRefresh && (
        <button
          type='button'
          className='secondary'
          onClick={onRefresh}
          disabled={busy}
        >
          {busy ? 'Refreshing…' : 'Refresh assigned counts'}
        </button>
      )}

      <div style={{ padding: '24px 24px 0' }}>
        <div style={{ maxWidth: '600px', margin: '0 auto' }}>
          <div style={INFO_CARD_STYLE}>
            <div style={INFO_LABEL_STYLE}>Academic Year</div>
            <div style={INFO_VALUE_STYLE}>{academicYear}</div>
          </div>

          <div style={INFO_CARD_STYLE}>
            <div style={INFO_LABEL_STYLE}>Term</div>
            <div style={INFO_VALUE_STYLE}>
  {offering.term?.name || `${offering.season} ${offering.academicYear}`}
</div>
          </div>

          <div style={INFO_CARD_STYLE}>
            <div style={INFO_LABEL_STYLE}>Status</div>
            <div style={INFO_VALUE_STYLE} style={{ ...STATUS_STYLE, ...statusClass }}>
              {statusText}
            </div>
          </div>

          <div style={INFO_CARD_STYLE}>
            <div style={INFO_LABEL_STYLE}>Instructors</div>
            <div style={INFO_VALUE_STYLE}>
              {instructors.length > 0
                ? instructors.join(', ')
                : 'None assigned'}
            </div>
          </div>

          <div style={INFO_CARD_STYLE}>
            <div style={INFO_LABEL_STYLE}>Eligible Groups</div>
            <div style={INFO_VALUE_STYLE}>
              {eligibleGroups.length > 0
                ? eligibleGroups.join(', ')
                : 'None configured'}
            </div>
          </div>
        </div>
      </div>

      <div className="slots-table-section">
        <h4 style={{ textAlign: 'center', marginBottom: '16px', color: '#334155' }}>
          Slot Groups
        </h4>
        {slots?.length > 0 ? (
          <div className="table-scroll">
            <table style={{ width: '100%', borderCollapse: 'separate', borderSpacing: '0' }}>
              <thead>
                <tr style={TABLE_HEADER_STYLE}>
                  <th style={{ padding: '10px 12px', textAlign: 'left' }}>Type</th>
                  <th style={{ padding: '10px 12px', textAlign: 'left' }}>Major</th>
                  <th style={{ padding: '10px 12px', textAlign: 'center' }}>Group</th>
                  <th style={{ padding: '10px 12px', textAlign: 'center' }}>Tutorial</th>
                  <th style={{ padding: '10px 12px', textAlign: 'left' }}>Day</th>
                  <th style={{ padding: '10px 12px', textAlign: 'right' }}>Start</th>
                  <th style={{ padding: '10px 12px', textAlign: 'right' }}>End</th>
                  <th style={{ padding: '10px 12px', textAlign: 'left' }}>Room</th>
                  <th style={{ padding: '10px 12px', textAlign: 'left' }}>Instructor</th>
                  <th style={{ padding: '10px 12px', textAlign: 'right' }}>Maximum</th>
                  <th style={{ padding: '10px 12px', textAlign: 'center' }}>Assigned</th>
                  <th style={{ padding: '10px 12px', textAlign: 'right' }}>Remaining</th>
                </tr>
              </thead>
              <tbody>
                {slots.map((slot, index) => (
                  <tr key={slot._id || index} style={{ fontSize: isSmallScreen ? '12px' : '13px' }}>
                    <td>{slot.componentType}</td>
                    <td>{offeringMajorLabel(slot.major || 'Both')}</td>
                    <td style={{ textAlign: 'center' }}>{slot.groupNumber || '—'}</td>
                    <td style={{ textAlign: 'center' }}>{slot.componentType === 'lecture' ? '—' : slot.tutorialNumber || '—'}</td>
                    <td>{slot.day}</td>
                    <td style={{ textAlign: 'right' }}>{slot.startTime}</td>
                    <td style={{ textAlign: 'right' }}>{slot.endTime}</td>
                    <td>{slot.room}</td>
                    <td>{slot.instructor || 'None'}</td>
                    <td style={{ textAlign: 'right' }}>{slot.maxCapacity}</td>
                    <td style={{ textAlign: 'center' }}>{slot.assignedStudentCount || 0}</td>
                    <td style={{ textAlign: 'right' }}>{slot.remainingCapacity ?? slot.maxCapacity - (slot.assignedStudentCount || 0)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p>No slots configured.</p>
        )}
      </div>
    </Modal>
  );
}
