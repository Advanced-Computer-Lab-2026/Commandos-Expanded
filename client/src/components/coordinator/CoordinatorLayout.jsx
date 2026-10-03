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
  if (user.role === 'Administrator' && ['/coordinator/advisors', '/coordinator/student-advisors'].includes(location.pathname)) return <Navigate to="/coordinator/students" replace />;
  if (!['Coordinator', 'Administrator'].includes(user.role)) return <main style={{ padding: 24 }}><p role="alert">Coordinator or administrator access is required.</p><button onClick={logout}>Sign out</button></main>;
  return <div className="admin-shell coordinator-shell"><aside className="admin-sidebar"><NavLink to="/" className="brand"><span className="brand-icon"><GraduationCap size={24} /></span><span>Commandos<span className="brand-subtitle">UNIVERSITY SCHEDULING</span></span></NavLink><p className="nav-label">{user.role === 'Coordinator' ? 'COORDINATION' : 'ADMINISTRATION'}</p><nav aria-label="Staff navigation"><NavLink to="/coordinator/students"><Users size={19} />Students</NavLink>{user.role === 'Coordinator' && <NavLink to="/coordinator/advisors"><UserRoundCheck size={19} />Advisor management</NavLink>}{user.role === 'Coordinator' && <NavLink to="/coordinator/student-advisors"><Users size={19} />Student advisor management</NavLink>}{user.role === 'Administrator' && <NavLink to="/admin/academic-terms"><CalendarDays size={19} />Academic administration</NavLink>}</nav><div className="sidebar-bottom"><span className="avatar">{user.fullName.slice(0, 1)}</span><div><strong>{user.fullName}</strong><small>{user.role}</small></div><button className="icon-button" aria-label="Sign out" onClick={logout}><LogOut size={18} /></button></div></aside><div className="admin-workspace"><header className="admin-topbar"><span>University scheduling<span className="breadcrumb">/ {user.role === 'Coordinator' ? 'Coordination' : 'Administration'}</span></span><span className="workspace-label">{user.role} workspace</span></header><main className="admin-main"><Outlet /></main></div></div>;
}

export default function CoordinatorLayout() {
  return localStorage.getItem('token') ? <SignedInLayout /> : <Navigate to="/login" replace />;
}