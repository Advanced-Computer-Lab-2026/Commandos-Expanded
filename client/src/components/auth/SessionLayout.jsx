import { Link, Outlet } from 'react-router-dom';
import { useAuth, homeForRole } from '../../context/authSession';

export default function SessionLayout() {
  const { user, logout } = useAuth();
  return <div className="session-layout">
    <header className="session-header"><Link to={homeForRole(user.role)}>Commandos</Link>
      <div><span>{user.fullName} · {user.role}</span><button className="secondary" onClick={() => logout()}>Sign out</button></div>
    </header>
    <Outlet />
  </div>;
}
