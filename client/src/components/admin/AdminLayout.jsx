import { NavLink, Navigate, Outlet, useNavigate } from 'react-router-dom';
import { GraduationCap, CalendarDays, BookOpen, LogOut, User, Users } from 'lucide-react';
import { currentUser } from '../../api/authApi';
import { useResource } from './adminHooks';
import ResourceState from './ResourceState';

const loadUser = (_, signal) => currentUser(signal);

export default function AdminLayout() {
  const session = useResource(loadUser, {});
  const navigate = useNavigate();

  if (!localStorage.getItem('token')) return <Navigate to="/login" replace />;

  function logout() {
    localStorage.removeItem('token');
    navigate('/login');
  }

  return (
    <div className="admin-shell">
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

        <p className="nav-label">ADMINISTRATION</p>

        <nav aria-label="Administration">
          <NavLink to="/admin/students">
            <Users size={19} />
            Students
          </NavLink>
          <NavLink to="/admin/academic-terms">
            <CalendarDays size={19} />
            Academic terms
          </NavLink>
          <NavLink to="/admin/course-catalogue">
            <BookOpen size={19} />
            Course catalogue
          </NavLink>
        </nav>

        <div className="sidebar-bottom">
          <NavLink
            to="/admin/profile"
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
              {session.data?.fullName?.slice(0, 1) || 'A'}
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
                {session.data?.fullName || 'Account'}
              </strong>
              <small
                style={{
                  display: 'block',
                  textOverflow: 'ellipsis',
                  overflow: 'hidden',
                  whiteSpace: 'nowrap',
                }}
              >
                {session.data?.role || 'Administration'}
              </small>
            </div>
          </NavLink>

          <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
            <NavLink
              to="/admin/profile"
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
            University scheduling <span className="breadcrumb">/ Administration</span>
          </span>
          <span className="workspace-label">Academic workspace</span>
        </header>

        <main className="admin-main">
          {session.loading || session.error ? (
            <>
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
            </>
          ) : session.data.role !== 'Administrator' ? (
            <div className="resource-state" role="alert">
              Administrator access is required for these pages.
            </div>
          ) : (
            <Outlet />
          )}
        </main>
      </div>
    </div>
  );
}
