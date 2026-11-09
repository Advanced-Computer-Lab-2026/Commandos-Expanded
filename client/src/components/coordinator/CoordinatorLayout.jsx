import {
  NavLink,
  Outlet,
  useLocation,
  Navigate,
} from 'react-router-dom';

import { useAuth } from '../../context/authSession';
import NotificationBell from '../common/NotificationBell';

import {
  GraduationCap,
  Users,
  UserRoundCheck,
  CalendarDays,
  BookOpen,
  LogOut,
  User,
  ClipboardList,
} from 'lucide-react';

export default function CoordinatorLayout() {
  const { user, logout } = useAuth();
  const location = useLocation();

  // Protect coordinator-specific routes from students and advisors.
  // We only do this if the user is actually logged in.
  if (user) {
    if (
      user.role !== 'Coordinator' &&
      user.role !== 'Administrator' &&
      (
        location.pathname === '/coordinator/advisors' ||
        location.pathname === '/coordinator/student-advisors' ||
        location.pathname === '/coordinator/students'
      )
    ) {
      return <Navigate to="/login" replace />;
    }
  }

  const getNavLabel = (role) => {
    if (role === 'Administrator') return 'ADMINISTRATION';
    if (role === 'Coordinator') return 'COORDINATION';
    if (role === 'Advisor') return 'ADVISING';

    return 'STUDENT WORKSPACE';
  };

  const profilePath =
    user?.role === 'Administrator'
      ? '/admin/profile'
      : user?.role === 'Coordinator'
        ? '/coordinator/profile'
        : user?.role === 'Advisor'
          ? '/advisor/profile'
          : '/student/profile';

  if (!user) return null;

  return (
    <div className="admin-shell coordinator-shell">
      <aside className="admin-sidebar">
        <NavLink to="/" className="brand">
          <span className="brand-icon">
            <GraduationCap size={24} />
          </span>

          <span>
            Commandos
            <span className="brand-subtitle">
              UNIVERSITY SCHEDULING
            </span>
          </span>
        </NavLink>

        <p className="nav-label">
          {getNavLabel(user.role)}
        </p>

        {/* Sidebar Navigation */}
        <nav aria-label="Role navigation">

          {/* Administrator Navigation */}
          {user.role === 'Administrator' && (
            <>
              <NavLink to="/admin/academic-terms">
                <CalendarDays size={19} />
                Academic terms
              </NavLink>

              <NavLink to="/admin/course-catalogue">
                <BookOpen size={19} />
                Course catalogue
              </NavLink>

              <NavLink to="/coordinator/students">
                <Users size={19} />
                Students
              </NavLink>
              <NavLink to="/coordinator/schedule-audit">
                <ClipboardList size={19} />
                Schedule audit history
              </NavLink>
            </>
          )}

          {/* Coordinator Navigation */}
          {user.role === 'Coordinator' && (
            <>
              <NavLink to="/coordinator/pending-work"><ClipboardList size={19} />Pending work</NavLink>
              <NavLink to="/coordinator/student-schedules">
                <CalendarDays size={19} />
                View Student Schedules
              </NavLink>
              <NavLink to="/coordinator/schedule-audit">
                <ClipboardList size={19} />
                Schedule audit history
              </NavLink>
              <NavLink to="/coordinator/students">
                <Users size={19} />
                Students
              </NavLink>

              <NavLink to="/coordinator/advisors">
                <UserRoundCheck size={19} />
                Advisor management
              </NavLink>

              <NavLink to="/coordinator/student-advisors">
                <Users size={19} />
                Student advisor management
              </NavLink>

              <NavLink to="/coordinator/schedule-templates">
                <CalendarDays size={19} />
                Schedule templates
              </NavLink>

              <NavLink to="/coordinator/mandatory-removal-requests">
                <BookOpen size={19} />
                Mandatory course removal requests
              </NavLink>
              <NavLink to="/coordinator/slot-changes">
                <ClipboardList size={19} />
                Slot-change requests
              </NavLink>
              <NavLink to="/coordinator/extra-hours-requests">
                <ClipboardList size={19} />
                Extra-hours requests
              </NavLink>
              <NavLink to="/coordinator/graduation-plans">
                <GraduationCap size={19} />
                Submitted Graduation Plans
              </NavLink>

              {/* Yassin Sprint 1 - Req 53 / 58 / 61 */}
            </>
          )}

          {/* Advisor Navigation */}
          {user.role === 'Advisor' && (
            <>
              <NavLink to="/advisor/student-schedules">
                <CalendarDays size={19} />
                View Student Schedules
              </NavLink>
              <NavLink to="/advisor/dashboard">
                <CalendarDays size={19} />
                Dashboard
              </NavLink>

              {/* Yassin Sprint 1 - Req 53 / 58 / 61 */}
              <NavLink to="/advisor/advising-students">
                <Users size={19} />
                Advising students
              </NavLink>

              <NavLink to="/advisor/slot-changes">
                <ClipboardList size={19} />
                Slot-change requests
              </NavLink>

              <NavLink to="/advisor/graduation-plans">
                <GraduationCap size={19} />
                My Graduation Plans
              </NavLink>
            </>
          )}

          {/* Student Navigation */}
          {['Normal Student', 'Advising Student'].includes(
            user.role
          ) && (
            <>
              <NavLink to="/student/registered-courses">
                <BookOpen size={19} /> Registered courses
              </NavLink>
              <NavLink to="/student/calendar"><CalendarDays size={19} />Calendar synchronization</NavLink>
              <NavLink to="/student/schedule">
                <CalendarDays size={19} /> View My Schedule
              </NavLink>
            </>
          )}

          {/* Advising Student Navigation */}
          {user.role === 'Advising Student' && (
            <>
              {/* Main branch academic-history feature */}
              <NavLink to="/student/history">
                <BookOpen size={19} />
                Academic history
              </NavLink>

              {/* Yassin Sprint 1 - Req 57 */}
              <NavLink to="/student/preferences">
                <CalendarDays size={19} />
                Scheduling preferences
              </NavLink>

              {/* Yassin Sprint 1 - Req 56 */}
              <NavLink to="/student/transcript">
                <BookOpen size={19} />
                Transcript
              </NavLink>

              {/* Yassin Sprint 1 - Req 89 */}
              <NavLink to="/student/wallet">
                <BookOpen size={19} />
                Wallet
              </NavLink>
              <NavLink to="/student/extra-hours-payment">
                <BookOpen size={19} />
                Extra-hours payment
              </NavLink>
              <NavLink to="/student/graduation-plan">
                <GraduationCap size={19} /> Graduation plan and exit exams
              </NavLink>

            </>
          )}

          {/* Advisor and Student Profile Navigation */}
          {[
            'Advisor',
            'Normal Student',
            'Advising Student',
          ].includes(user.role) && (
            <NavLink to={profilePath}>
              <User size={19} />
              {user.role === 'Advisor' ? 'View profile' : 'Manage Profile'}
            </NavLink>
          )}
        </nav>

        {/* Bottom-Left Pinned Profile & Logout Bar */}
        <div className="sidebar-bottom">
          <NavLink
            to={profilePath}
            title="View my profile"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.625rem',
              textDecoration: 'none',
              color: 'inherit',
              flex: 1,
              minWidth: 0,
            }}
          >
            <span className="avatar">
              {user.fullName?.slice(0, 1) || 'U'}
            </span>

            <div
              style={{
                minWidth: 0,
                overflow: 'hidden',
              }}
            >
              <strong
                style={{
                  display: 'block',
                  textOverflow: 'ellipsis',
                  overflow: 'hidden',
                  whiteSpace: 'nowrap',
                }}
              >
                {user.fullName}
              </strong>

              <small
                style={{
                  display: 'block',
                  textOverflow: 'ellipsis',
                  overflow: 'hidden',
                  whiteSpace: 'nowrap',
                }}
              >
                {user.role}
              </small>
            </div>
          </NavLink>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '4px',
            }}
          >
            <NavLink
              to={profilePath}
              className="icon-button"
              aria-label="View profile"
              title="View profile"
            >
              <User size={18} />
            </NavLink>

            <button
              className="icon-button"
              aria-label="Sign out"
              title="Sign out"
              onClick={() => logout()}
            >
              <LogOut size={18} />
            </button>
          </div>
        </div>
      </aside>

      <div className="admin-workspace">
        <header className="admin-topbar">
          <span>
            University scheduling
            <span className="breadcrumb">
              / {user.role} workspace
            </span>
          </span>

          <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
            <NotificationBell />
            <span className="workspace-label">{user.role}</span>
          </div>
        </header>

        <main className="admin-main">
          <Outlet context={{ user }} />
        </main>
      </div>
    </div>
  );
}
