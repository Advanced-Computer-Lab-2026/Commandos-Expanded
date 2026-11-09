import { NavLink, Outlet } from 'react-router-dom';
import { GraduationCap, CalendarDays, BookOpen, LogOut, User, Users, Layers, ClipboardList, ReceiptText } from 'lucide-react';
import { useAuth } from '../../context/authSession';
import NotificationBell from '../common/NotificationBell';

export default function AdminLayout() {
  const { user, logout } = useAuth();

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
          <NavLink to="/admin/users">
            <Users size={19} />
            User accounts
          </NavLink>
          <NavLink to="/admin/students">
            <Users size={19} />
            Students
          </NavLink>
          <NavLink to="/admin/student-schedules">
            <CalendarDays size={19} />
            View Student Schedules
          </NavLink>
          <NavLink to="/admin/schedule-audit">
            <ClipboardList size={19} />
            Schedule audit history
          </NavLink>
          <NavLink to="/admin/financial-records"><ReceiptText size={19} /> Financial records</NavLink>
          <NavLink to="/admin/academic-terms">
            <CalendarDays size={19} />
            Academic terms
          </NavLink>
          <NavLink to="/admin/course-catalogue">
            <BookOpen size={19} />
            Course catalogue
          </NavLink>
          <NavLink to="/admin/course-offerings">
            <Layers size={19} />
            Course offerings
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
              {user?.fullName?.slice(0, 1) || 'A'}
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
                {user?.fullName || 'Account'}
              </strong>
              <small
                style={{
                  display: 'block',
                  textOverflow: 'ellipsis',
                  overflow: 'hidden',
                  whiteSpace: 'nowrap',
                }}
              >
                {user?.role || 'Administration'}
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
            University scheduling <span className="breadcrumb">/ Administration</span>
          </span>
          <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
            <NotificationBell />
            <span className="workspace-label">Academic workspace</span>
          </div>
        </header>

        <main className="admin-main">
          <Outlet context={{ user }} />
        </main>
      </div>
    </div>
  );
}
