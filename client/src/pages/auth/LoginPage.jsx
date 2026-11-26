import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { BookOpen, CalendarDays, UserRoundCheck } from 'lucide-react';
import { useSubmission } from '../../components/admin/adminHooks';
import { useAuth, homeForRole } from '../../context/authSession';
import SessionStatus from '../../components/auth/SessionStatus';
import AuthPageLayout from '../../components/auth/AuthPageLayout';

const workspaceItems = [
  { label: 'Weekly schedules', icon: CalendarDays },
  { label: 'Academic advising', icon: UserRoundCheck },
  { label: 'Academic records', icon: BookOpen },
];

export default function LoginPage() {
  const [email, setEmail] = useState(''), [password, setPassword] = useState('');
  const navigate = useNavigate();
  const location = useLocation();
  const { signIn, status, user, error: sessionError } = useAuth();
  const { busy, error, submit } = useSubmission(user => navigate(homeForRole(user.role), { replace: true }));

  if (status === 'loading' || status === 'error') return <SessionStatus />;
  if (user) return <Navigate to={homeForRole(user.role)} replace />;

  return (
    <AuthPageLayout heading={<>Your academic<br />workspace, together.</>}
      description="Schedules, advising and academic records in one place." items={workspaceItems}>
        <h1 id="auth-title">Welcome back</h1>
        <p className="auth-form-description">Sign in with your existing GUC account.</p>
        {location.state?.passwordReset && <p className="reset-notice" role="status">Password reset successfully. Sign in with your new password.</p>}
        <form aria-busy={busy} onSubmit={e => { e.preventDefault(); submit(() => signIn({ email: email.trim(), password })); }}>
          <fieldset disabled={busy}>
            <label>GUC email
              <input type="email" autoComplete="username" autoCapitalize="none" spellCheck={false} maxLength={254} value={email} onChange={e => setEmail(e.target.value)} required />
            </label>
            <div className="auth-field">
              <div className="auth-field-heading">
                <label htmlFor="login-password">Password</label>
                <Link to="/reset-password">Forgot your password?</Link>
              </div>
              <input id="login-password" type="password" autoComplete="current-password" maxLength={1024} value={password} onChange={e => setPassword(e.target.value)} required />
            </div>
          </fieldset>
          {(error || sessionError) && <p className="form-error" role="alert">{error || sessionError}</p>}
          <button type="submit" className="auth-submit" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
        </form>
        <div className="auth-account-help">
          <p>Use your university-provided account.</p>
          <dl><div><dt>Students</dt><dd>@student.guc.edu.eg</dd></div><div><dt>Staff</dt><dd>@guc.edu.eg</dd></div></dl>
        </div>
    </AuthPageLayout>
  );
}
