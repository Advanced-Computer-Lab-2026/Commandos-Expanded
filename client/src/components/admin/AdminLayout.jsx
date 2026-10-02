import { NavLink, Navigate, Outlet, useNavigate } from 'react-router-dom';
import { GraduationCap, CalendarDays, BookOpen, Users, LogOut, LayoutDashboard, FileText } from 'lucide-react';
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

  const role = session.data?.role;

  return (
    <div className="admin-shell">
      <aside className="admin-sidebar">
        <NavLink to="/" className="brand">
          <span className="brand-icon"><GraduationCap size={24} /></span>
          <span>Commandos<span className="brand-subtitle">UNIVERSITY SCHEDULING</span></span>
        </NavLink>

        {role === 'Administrator' && (
          <>
            <p className="nav-label">ADMINISTRATION</p>
            <nav aria-label="Administration">
              <NavLink to="/admin/academic-terms"><CalendarDays size={19} />Academic terms</NavLink>
              <NavLink to="/admin/course-catalogue"><BookOpen size={19} />Course catalogue</NavLink>
            </nav>
          </>
        )}

        {(role === 'Coordinator' || role === 'Administrator') && (
          <>
            <p className="nav-label">COORDINATOR</p>
            <nav aria-label="Coordinator">
              <NavLink to="/coordinator/dashboard"><LayoutDashboard size={19} />Dashboard</NavLink>
              <NavLink to="/coordinator/students"><Users size={19} />Students</NavLink>
              <NavLink to="/coordinator/advisors"><Users size={19} />Advisors</NavLink>
              <NavLink to="/coordinator/templates"><FileText size={19} />Templates</NavLink>
            </nav>
          </>
        )}

        <div className="sidebar-bottom">
          <span className="avatar">{session.data?.fullName?.slice(0, 1) || 'A'}</span>
          <div>
            <strong>{session.data?.fullName || 'Account'}</strong>
            <small>{session.data?.role || 'Administration'}</small>
          </div>
          <button className="icon-button" aria-label="Sign out" onClick={logout}><LogOut size={18} /></button>
        </div>
      </aside>
      <div className="admin-workspace">
        <header className="admin-topbar">
          <span>University scheduling <span className="breadcrumb">/ {role === 'Coordinator' ? 'Coordinator' : 'Administration'}</span></span>
          <span className="workspace-label">{role === 'Coordinator' ? 'Coordinator workspace' : 'Academic workspace'}</span>
        </header>
        <main className="admin-main">
          {session.loading || session.error ? (
            <>
              <ResourceState loading={session.loading} error={session.error} retry={session.reload} />
              {session.error && <button className="secondary" onClick={logout}>Return to sign in</button>}
            </>
          ) : (
            (role === 'Administrator' || role === 'Coordinator')
              ? <Outlet />
              : <div className="resource-state" role="alert">Administrator access is required for these pages.</div>
          )}
        </main>
      </div>
    </div>
  );
}
