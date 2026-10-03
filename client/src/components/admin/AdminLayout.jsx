import { NavLink, Outlet } from 'react-router-dom';
import { GraduationCap, CalendarDays, BookOpen, LogOut } from 'lucide-react';
import { useAuth } from '../../context/authSession';
export default function AdminLayout() {
  const { user, logout } = useAuth();
  return <div className="admin-shell">
    <aside className="admin-sidebar">
      <NavLink to="/" className="brand"><span className="brand-icon"><GraduationCap size={24} /></span><span>Commandos<span className="brand-subtitle">UNIVERSITY SCHEDULING</span></span></NavLink>
      <p className="nav-label">ADMINISTRATION</p>
      <nav aria-label="Administration">
        <NavLink to="/admin/academic-terms"><CalendarDays size={19} />Academic terms</NavLink>
        <NavLink to="/admin/course-catalogue"><BookOpen size={19} />Course catalogue</NavLink>
      </nav>
      <div className="sidebar-bottom"><span className="avatar">{user.fullName.slice(0, 1)}</span>
        <div><strong>{user.fullName}</strong><small>{user.role}</small></div>
        <button className="icon-button" aria-label="Sign out" onClick={() => logout()}><LogOut size={18} /></button>
      </div>
    </aside>
    <div className="admin-workspace">
      <header className="admin-topbar"><span>University scheduling <span className="breadcrumb">/ Administration</span></span><span className="workspace-label">Academic workspace</span></header>
      <main className="admin-main"><Outlet /></main>
    </div>
  </div>;
}
