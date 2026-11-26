import { useEffect, useState } from 'react';
import { getMyProfile } from '../../api/profileApi';
import { AlertTriangle, CheckCircle2, RefreshCw } from 'lucide-react';
import { useAuth } from '../../context/authSession';

export function StudentDashboard() {
  const { user } = useAuth();
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  const reload = () => {
    setLoading(true);
    setError(false);
    setReloadKey((k) => k + 1);
  };

  useEffect(() => {
    let cancelled = false;

    getMyProfile()
      .then((res) => {
        if (cancelled) return;
        if (res && res.data) {
          setProfile(res.data);
          setError(false);
        } else {
          setError(true);
        }
      })
      .catch(() => {
        if (!cancelled) setError(true);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  if (loading) {
    return (
      <div className="resource-state">
        <p>Loading your student records…</p>
      </div>
    );
  }

  if (error || !profile) {
    return (
      <div className="resource-state" role="alert">
        <p style={{ color: '#b91c1c', fontWeight: 600, fontSize: '15px' }}>
          Cannot connect to the database. try again
        </p>
        <button type="button" className="secondary" onClick={reload}>
          <RefreshCw size={15} /> Retry
        </button>
      </div>
    );
  }

  const isProbation = profile.academicStanding === 'Probation';

  return (
    <div>
      <div className="page-heading">
        <div>
          <p className="eyebrow">ACADEMIC WORKSPACE</p>
          <h1>Welcome, {profile.fullName}</h1>
          <p>{user.role === 'Advising Student' ? 'Semester overview, advising status, and registered courses.' : 'Semester overview and registered courses.'}</p>
        </div>

      </div>

      <div className={`info-strip ed-standing ${isProbation ? "ed-standing--probation" : ""}`}>
        {isProbation ? <AlertTriangle size={22} /> : <CheckCircle2 size={22} />}
        <div>
          <strong>Academic standing: {profile.academicStanding || "Good Standing"}</strong>
          <p>{isProbation
            ? "You are on academic probation. Please coordinate with your assigned advisor before finalizing course registration."
            : "Your academic standing is in good order. You may register for your scheduled courses as per the academic calendar."}</p>
        </div>
      </div>
      <div className="ed-student-facts">
        {[
          ["Student ID", profile.studentId || "—"],
          ["Major", profile.major || "Undeclared"],
          ["Current semester", `Semester ${profile.currentSemester || "—"}`],
          [user.role === "Advising Student" ? "Assigned advisor" : "Academic support", profile.assignedAdvisor?.fullName || (user.role === "Advising Student" ? "Not assigned" : "Academic Office")],
        ].map(([label, value]) => <div key={label}><small>{label}</small><strong>{value}</strong></div>)}
      </div>

    </div>
  );
}

export default StudentDashboard;
