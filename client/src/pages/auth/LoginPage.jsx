import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { BookOpen, CalendarDays, GraduationCap, UserRoundCheck } from 'lucide-react';
import { useSubmission } from '../../components/admin/adminHooks';
import { useAuth, homeForRole } from '../../context/authSession';
import SessionStatus from '../../components/auth/SessionStatus';
import './login.css';

export default function LoginPage() {
  const [email, setEmail] = useState(''), [password, setPassword] = useState('');
  const navigate = useNavigate();
  const location = useLocation();
  const { signIn, status, user, error: sessionError } = useAuth();
  const { busy, error, submit } = useSubmission(user => navigate(homeForRole(user.role), { replace: true }));

  if (status === 'loading' || status === 'error') return <SessionStatus />;
  if (user) return <Navigate to={homeForRole(user.role)} replace />;

  return (
    <main className="admin-login commandos-login">
      <div className="login-layout">
      <aside className="login-overview" aria-label="About Commandos">
        <div className="login-brand"><GraduationCap size={30} aria-hidden="true" /><span><strong>Commandos</strong><span>University scheduling</span></span></div>
        <div className="login-introduction">
          <h2>Your academic <br />workspace, together.</h2>
          <p>Schedules, advising and academic records in one place.</p>
          <ul className="login-features">
            <li><CalendarDays size={21} aria-hidden="true" /><span><strong>Weekly schedules</strong><span>View your courses and meeting times.</span></span></li>
            <li><UserRoundCheck size={21} aria-hidden="true" /><span><strong>Academic advising</strong><span>Follow your advising workflow and requests.</span></span></li>
            <li><BookOpen size={21} aria-hidden="true" /><span><strong>Academic records</strong><span>Access student information and progress.</span></span></li>
          </ul>
        </div>
        <p className="login-overview-footer">For GUC students and staff</p>
      </aside>
      <section className="login-form-panel" aria-labelledby="login-title">
      <div className="login-card">
        <h1 id="login-title">Welcome back</h1>
        <p className="login-description">Sign in with your existing GUC account.</p>
        {location.state?.passwordReset && <p className="reset-notice" role="status">Password reset successfully. Sign in with your new password.</p>}
        <form aria-busy={busy} onSubmit={e => { e.preventDefault(); submit(() => signIn({ email: email.trim(), password })); }}>
          <fieldset disabled={busy}>
            <div className="login-field"><label htmlFor="login-email">GUC email</label>
              <input id="login-email" type="email" autoComplete="username" autoCapitalize="none" spellCheck={false} maxLength={254} value={email} onChange={e => setEmail(e.target.value)} required />
            </div>
            <div className="login-field"><div className="login-password-label"><label htmlFor="login-password">Password</label><Link to="/reset-password">Forgot your password?</Link></div>
              <input id="login-password" type="password" autoComplete="current-password" maxLength={1024} value={password} onChange={e => setPassword(e.target.value)} required />
            </div>
          </fieldset>
          {(error || sessionError) && <p className="form-error" role="alert">{error || sessionError}</p>}
          <button type="submit" className="primary" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
        </form>
        <div className="login-account-guide" aria-label="University account guidance">
          <p>Use your university-provided account.</p>
          <dl><div><dt>Students</dt><dd>@student.guc.edu.eg</dd></div><div><dt>Staff</dt><dd>@guc.edu.eg</dd></div></dl>
        </div>
      </div>
      </section>
      </div>
    </main>
  );
}
