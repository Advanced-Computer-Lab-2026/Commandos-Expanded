import { Navigate, Outlet } from 'react-router-dom';
import { useAuth, homeForRole } from '../../context/authSession';
import SessionStatus from './SessionStatus';

export default function ProtectedRoute({ roles }) {
  const { status, user } = useAuth();
  if (status === 'loading' || status === 'error') return <SessionStatus />;
  if (!user) return <Navigate to="/login" replace />;
  if (roles && !roles.includes(user.role)) return <Navigate to={homeForRole(user.role)} replace />;
  return <Outlet />;
}
