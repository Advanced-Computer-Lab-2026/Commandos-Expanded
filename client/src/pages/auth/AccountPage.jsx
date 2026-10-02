import { Navigate, useNavigate } from 'react-router-dom';
import { currentUser } from '../../api/authApi';
import { roleHome } from '../../api/roleHome';
import { useResource } from '../../components/admin/adminHooks';
import ResourceState from '../../components/admin/ResourceState';
const loadUser = (_, signal) => currentUser(signal);
function SignedInAccount() {
  const session = useResource(loadUser,{}), navigate = useNavigate();
  function logout() { localStorage.removeItem('token'); navigate('/login',{replace:true}); }
  if (session.loading || session.error) return <main style={{padding:24}}><ResourceState loading={session.loading} error={session.error} retry={session.reload} />{session.error && <button onClick={logout}>Return to sign in</button>}</main>;
  if (roleHome(session.data.role) !== '/account') return <Navigate to={roleHome(session.data.role)} replace />;
  return <main style={{padding:24}}><h1>Welcome, {session.data.fullName}</h1><p>Signed in as {session.data.role}.</p><p>Your role’s dashboard is not available yet.</p><button onClick={logout}>Sign out</button></main>;
}
export default function AccountPage() { return localStorage.getItem('token') ? <SignedInAccount /> : <Navigate to="/login" replace />; }
