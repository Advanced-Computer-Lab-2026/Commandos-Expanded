import React from 'react';

const ExtraHoursStatusTimeline = ({ request }) => {
  if (!request) return null;

  const stages = [
    { status: 'Awaiting Coordinator Approval', label: 'Requested', color: '#6c757d' },
    { status: 'Awaiting Payment Choice', label: 'Approved', color: '#007bff' },
    { status: 'Paid', label: 'Settled', color: '#28a745' },
    { status: 'Deferred to Next Installment', label: 'Deferred', color: '#6f42c1' },
  ];

  // Find the current index in the workflow
  const currentStatus = request.settlementStatus;
  const currentIndex = stages.findIndex(s => s.status === currentStatus);

  // For the timeline, we want to mark everything up to the current status as complete.
  // Since the timeline is linear, this is simple.

  return (
    <div className="timeline-container">
      <div className="timeline-track">
        {stages.map((stage, idx) => {
          const isCompleted = idx <= currentIndex;
          const isCurrent = idx === currentIndex;

          return (
            <div key={idx} className={`timeline-step ${isCompleted ? 'completed' : ''} ${isCurrent ? 'current' : ''}`}>
              <div className="step-dot" style={{ backgroundColor: isCompleted ? stage.color : '#ddd' }} />
              <span className="step-label">{stage.label}</span>
            </div>
          );
        })}
      </div>
      <style jsx>{`
        .timeline-container {
          padding: 2rem 0;
          width: 100%;
        }
        .timeline-track {
          display: flex;
          justify-content: space-between;
          position: relative;
          max-width: 600px;
          margin: 0 auto;
        }
        .timeline-track::before {
          content: '';
          position: absolute;
          top: 10px;
          left: 0;
          right: 0;
          height: 4px;
          background: #eee;
          z-index: 0;
        }
        .timeline-step {
          position: relative;
          z-index: 1;
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 0.5rem;
          width: 100px;
        }
        .step-dot {
          width: 20px;
          height: 20px;
          border-radius: 50%;
          border: 3px solid white;
          box-shadow: 0 0 0 2px #eee;
          transition: all 0.3s;
        }
        .completed .step-dot {
          box-shadow: 0 0 0 2px transparent;
        }
        .current .step-dot {
          transform: scale(1.2);
          box-shadow: 0 0 8px rgba(0,0,0,0.2);
        }
        .step-label {
          font-size: 0.8rem;
          font-weight: 500;
          color: #666;
          text-align: center;
        }
        .completed .step-label {
          color: #333;
          font-weight: bold;
        }
      `}</style>
    </div>
  );
};

export default ExtraHoursStatusTimeline;
