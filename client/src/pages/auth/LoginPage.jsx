import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { GraduationCap } from 'lucide-react';
import { login } from '../../api/authApi';
import { useAuth } from '../../context/AuthContext';
import { useSubmission } from '../../components/admin/adminHooks';
export default function LoginPage() {
  const [email, setEmail] = useState(''), [password, setPassword] = useState('');
  const navigate = useNavigate();
  const { login: setSession } = useAuth();
  const { busy, error, submit } = useSubmission(result => {
    setSession(result.token, result.user);
    const destinations = {
      Administrator: '/admin/academic-terms',
      Coordinator: '/coordinator/students',
      'Normal Student': '/student/home',
      'Advising Student': '/student/home',
    };
    navigate(destinations[result.user.role] || '/login', { replace: true });
  });
  return <main className="admin-login"><div className="login-card"><GraduationCap size={34} /><p className="eyebrow">COMMANDOS · UNIVERSITY SCHEDULING</p><h1>Welcome back</h1><p>Sign in with your existing GUC account.</p><form onSubmit={e => { e.preventDefault(); submit(() => login({ email, password })); }}><fieldset disabled={busy}><label>GUC email<input type="email" autoComplete="username" value={email} onChange={e => setEmail(e.target.value)} required /></label><label>Password<input type="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} required /></label></fieldset>{error && <p className="form-error" role="alert">{error}</p>}<button className="primary" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button></form><Link to="/">Back to home</Link></div></main>;
}
