
const StudentAdvisingOverviewBanner = ({ data }) => {
  if (!data) return null;

  const {
    fullName,
    currentSemester,
    academicStanding,
    advisingReasons,
    calculatedAllowance,
    bachelorProjectEligible
  } = data;

  const isProbation = academicStanding === 'Probation';

  return (
    <div className={`advising-banner ${isProbation ? 'probation-style' : 'standard-style'}`}>
      <div className="banner-content">
        <div className="banner-header">
          <h2>Advising Overview: {fullName}</h2>
          <span className={`status-badge ${isProbation ? 'badge-probation' : 'badge-good'}`}>
            {academicStanding}
          </span>
        </div>

        <div className="banner-grid">
          <div className="banner-item">
            <span className="label">Semester:</span>
            <span className="value">{currentSemester}</span>
          </div>
          <div className="banner-item">
            <span className="label">Credit Allowance:</span>
            <span className="value">{calculatedAllowance} Hours</span>
          </div>
          <div className="banner-item">
            <span className="label">BP Eligible:</span>
            <span className="value">{bachelorProjectEligible ? '✅ Yes' : '❌ No'}</span>
          </div>
          <div className="banner-item"><span className="label">Workflow status:</span><span className="value">{data.workflowStatus}</span></div>
          <div className="banner-item"><span className="label">Blocking step:</span><span className="value">{data.blockingStep}</span></div>
        </div>

        {advisingReasons && advisingReasons.length > 0 && (
          <div className="banner-reasons">
            <strong>Advising Reasons:</strong>
            <ul>
              {advisingReasons.map((reason, idx) => (
                <li key={idx}>{reason}</li>
              ))}
            </ul>
          </div>
        )}
      </div>
      {data.bachelorProjectAssessment?.reason && <p>{data.bachelorProjectAssessment.reason}</p>}
      <style jsx>{`
        .advising-banner {
          padding: 1.5rem;
          border-radius: 8px;
          margin-bottom: 2rem;
          border-left: 6px solid;
        }
        .standard-style {
          background: var(--accent-bg);
          border-color: var(--accent);
          color: var(--text);
        }
        .probation-style {
          background: rgba(220, 53, 69, 0.1);
          border-color: #dc3545;
          color: var(--text);
        }
        .banner-header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          margin-bottom: 1rem;
        }
        .banner-grid {
          display: grid;
          grid-template-columns: repeat(3, 1fr);
          gap: 1rem;
          margin-bottom: 1rem;
        }
        .banner-item {
          display: flex;
          flex-direction: column;
        }
        .label {
          font-size: 0.85rem;
          opacity: 0.8;
        }
        .value {
          font-weight: bold;
          font-size: 1.1rem;
          color: var(--text-h);
        }
        .status-badge {
          padding: 0.25rem 0.75rem;
          border-radius: 12px;
          font-size: 0.8rem;
          font-weight: bold;
        }
        .badge-good { background: #d4edda; color: #155724; }
        .badge-probation { background: #f8d7da; color: #721c24; }
        .banner-reasons {
          font-size: 0.9rem;
          background: var(--code-bg);
          padding: 0.5rem;
          border-radius: 4px;
        }
        .banner-reasons ul {
          margin: 0.2rem 0 0 1.2rem;
          padding: 0;
        }
      `}</style>
    </div>
  );
};

export default StudentAdvisingOverviewBanner;
