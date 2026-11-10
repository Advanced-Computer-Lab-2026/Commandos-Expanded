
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
    </div>
  );
};

export default StudentAdvisingOverviewBanner;
