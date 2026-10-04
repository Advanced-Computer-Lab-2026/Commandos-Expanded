import { NavLink, Navigate, Outlet, useNavigate, useLocation } from 'react-router-dom';
import { currentUser } from '../../api/authApi';
import { useResource } from '../admin/adminHooks';
import ResourceState from '../admin/ResourceState';
import { 
  GraduationCap, 
  Users, 
  UserRoundCheck, 
  CalendarDays, 
  BookOpen, 
  LogOut, 
  User 
} from 'lucide-react';

const loadUser = (_, signal) => currentUser(signal);

function SignedInLayout() {
  const session = useResource(loadUser, {});
  const navigate = useNavigate();
  const location = useLocation();

  function logout() {
    localStorage.removeItem('token');
    navigate('/login', { replace: true });
  }

  if (session.loading || session.error) {
    return (
      <main style={{ padding: 24 }}>
        <ResourceState
          loading={session.loading}
          error={session.error}
          retry={session.reload}
        />
        {session.error && (
          <button className="secondary" onClick={logout}>
            Return to sign in
          </button>
        )}
      </main>
    );
  }

  const user = session.data;

  // Protect coordinator-specific routes from students and advisors
  if (
    user.role !== 'Coordinator' &&
    user.role !== 'Administrator' &&
    (location.pathname === '/coordinator/advisors' ||
     location.pathname === '/coordinator/student-advisors' ||
     location.pathname === '/coordinator/students')
  ) {
    return <Navigate to="/login" replace />;
  }

  const getNavLabel = (role) => {
    if (role === 'Administrator') return 'ADMINISTRATION';
    if (role === 'Coordinator') return 'COORDINATION';
    if (role === 'Advisor') return 'ADVISING';
    return 'STUDENT WORKSPACE';
  };

  const profilePath =
    user.role === 'Administrator' ? '/admin/profile' :
    user.role === 'Coordinator' ? '/coordinator/profile' :
    user.role === 'Advisor' ? '/advisor/profile' :
    '/student/profile';

  return (
    <div className="admin-shell coordinator-shell">
      <aside className="admin-sidebar">
        <NavLink to="/" className="brand">
          <span className="brand-icon">
            <GraduationCap size={24} />
          </span>
          <span>
            Commandos
            <span className="brand-subtitle">UNIVERSITY SCHEDULING</span>
          </span>
        </NavLink>

        <p className="nav-label">{getNavLabel(user.role)}</p>

        {/* Sidebar Navigation */}
        <nav aria-label="Role navigation">
          {/* Administrator Navigation */}
          {user.role === 'Administrator' && (
            <>
              <NavLink to="/admin/academic-terms">
                <CalendarDays size={19} /> Academic terms
              </NavLink>
              <NavLink to="/admin/course-catalogue">
                <BookOpen size={19} /> Course catalogue
              </NavLink>
              <NavLink to="/coordinator/students">
                <Users size={19} /> Students
              </NavLink>
            </>
          )}

          {/* Coordinator Navigation */}
          {user.role === 'Coordinator' && (
            <>
              <NavLink to="/coordinator/students">
                <Users size={19} /> Students
              </NavLink>
              <NavLink to="/coordinator/advisors">
                <UserRoundCheck size={19} /> Advisor management
              </NavLink>
              <NavLink to="/coordinator/student-advisors">
                <Users size={19} /> Student advisor management
              </NavLink>
            </>
          )}

          {/* Advisor Navigation */}
          {user.role === 'Advisor' && (
            <>
              <NavLink to="/advisor/dashboard">
                <CalendarDays size={19} /> Dashboard
              </NavLink>
              <NavLink to="/advisor/students">
                <Users size={19} /> My Students
              </NavLink>
            </>
          )}

          {/* Advisor and Students: STRICTLY "View profile" ONLY */}
          {['Advisor', 'Normal Student', 'Advising Student'].includes(user.role) && (
            <NavLink to={profilePath}>
              <User size={19} />
              View profile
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
            <div style={{ minWidth: 0, overflow: 'hidden' }}>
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

          <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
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
              onClick={logout}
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
            <span className="breadcrumb">/ {user.role} workspace</span>
          </span>
          <span className="workspace-label">{user.role}</span>
        </header>

        <main className="admin-main">
          <Outlet context={{ user }} />
        </main>
      </div>
    </div>
  );
}

export default function CoordinatorLayout() {
  return localStorage.getItem('token') ? <SignedInLayout /> : <Navigate to="/login" replace />;
}