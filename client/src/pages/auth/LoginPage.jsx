import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { GraduationCap } from 'lucide-react';
import { useSubmission } from '../../components/admin/adminHooks';
import { useAuth, homeForRole } from '../../context/authSession';
import SessionStatus from '../../components/auth/SessionStatus';

export default function LoginPage() {
  const [email, setEmail] = useState(''), [password, setPassword] = useState('');
  const navigate = useNavigate();
  const location = useLocation();
  const { signIn, status, user, error: sessionError } = useAuth();
  const { busy, error, submit } = useSubmission(user => navigate(homeForRole(user.role), { replace: true }));

  if (status === 'loading' || status === 'error') return <SessionStatus />;
  if (user) return <Navigate to={homeForRole(user.role)} replace />;

  return (
    <main className="admin-login">
      <div className="login-card">
        <GraduationCap size={34} />
        <p className="eyebrow">COMMANDOS · UNIVERSITY SCHEDULING</p>
        <h1>Welcome back</h1>
        <p>Sign in with your existing GUC account.</p>
        {location.state?.passwordReset && <p className="reset-notice" role="status">Password reset successfully. Sign in with your new password.</p>}
        <form aria-busy={busy} onSubmit={e => { e.preventDefault(); submit(() => signIn({ email: email.trim(), password })); }}>
          <fieldset disabled={busy}>
            <label>GUC email
              <input type="email" autoComplete="username" autoCapitalize="none" spellCheck={false} maxLength={254} value={email} onChange={e => setEmail(e.target.value)} required />
            </label>
            <label>Password
              <input type="password" autoComplete="current-password" maxLength={1024} value={password} onChange={e => setPassword(e.target.value)} required />
            </label>
          </fieldset>
          {(error || sessionError) && <p className="form-error" role="alert">{error || sessionError}</p>}
          <button className="primary" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
        </form>
        <p><Link to="/reset-password">Forgot your password?</Link></p>
        <p className="login-help">Use your university-provided account. Students use @student.guc.edu.eg; staff use @guc.edu.eg.</p>
      </div>
    </main>
  );
}
