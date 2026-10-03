import { NavLink, Navigate, Outlet, useNavigate } from 'react-router-dom';
import { GraduationCap, CalendarDays, BookOpen, Users, LogOut, LayoutDashboard, FileText } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import ResourceState from './ResourceState';

export default function AdminLayout({ allowedRoles = ['Administrator', 'Coordinator'] }) {
  const { user, loading, logout } = useAuth();
  const navigate = useNavigate();

  if (loading) {
    return (
      <div className="admin-shell">
        <div className="admin-main">
          <ResourceState loading={true} />
        </div>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  const role = user.role;
  if (!allowedRoles.includes(role)) {
    return <Navigate to={role === 'Coordinator' ? '/coordinator/students' : '/login'} replace />;
  }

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
              <NavLink to="/admin/students"><Users size={19} />Students</NavLink>
            </nav>
          </>
        )}

        {role === 'Coordinator' && (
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
          <span className="avatar">{user.fullName?.slice(0, 1) || 'A'}</span>
          <div>
            <strong>{user.fullName || 'Account'}</strong>
            <small>{user.role || 'Administration'}</small>
          </div>
          <button className="icon-button" aria-label="Sign out" onClick={() => { logout(); navigate('/login'); }}><LogOut size={18} /></button>
        </div>
      </aside>
      <div className="admin-workspace">
        <header className="admin-topbar">
          <span>University scheduling <span className="breadcrumb">/ {role === 'Coordinator' ? 'Coordinator' : 'Administration'}</span></span>
          <span className="workspace-label">{role === 'Coordinator' ? 'Coordinator workspace' : 'Academic workspace'}</span>
        </header>
        <main className="admin-main">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
