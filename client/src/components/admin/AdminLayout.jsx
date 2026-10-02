import { NavLink, Navigate, Outlet, useNavigate } from 'react-router-dom';
import { GraduationCap, CalendarDays, BookOpen, Users, LogOut } from 'lucide-react';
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
          <span className="brand-icon"><GraduationCap size={24} /></span>
          <span>Commandos<span className="brand-subtitle">UNIVERSITY SCHEDULING</span></span>
        </NavLink>
        <p className="nav-label">ADMINISTRATION</p>
        <nav aria-label="Administration">
          <NavLink to="/admin/academic-terms"><CalendarDays size={19} />Academic terms</NavLink>
          <NavLink to="/admin/course-catalogue"><BookOpen size={19} />Course catalogue</NavLink>
          {(session.data?.role === 'Coordinator' || session.data?.role === 'Administrator') && (
            <NavLink to="/coordinator/students"><Users size={19} />Students</NavLink>
          )}
        </nav>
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
          <span>University scheduling <span className="breadcrumb">/ Administration</span></span>
          <span className="workspace-label">Academic workspace</span>
        </header>
        <main className="admin-main">
          {session.loading || session.error ? (
            <>
              <ResourceState loading={session.loading} error={session.error} retry={session.reload} />
              {session.error && <button className="secondary" onClick={logout}>Return to sign in</button>}
            </>
          ) : (
            (session.data.role === 'Administrator' || session.data.role === 'Coordinator')
              ? <Outlet />
              : <div className="resource-state" role="alert">Administrator access is required for these pages.</div>
          )}
        </main>
      </div>
    </div>
  );
}
