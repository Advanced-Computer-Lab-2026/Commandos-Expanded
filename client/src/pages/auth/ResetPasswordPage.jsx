import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, GraduationCap, KeyRound, Mail } from 'lucide-react';
import { requestPasswordReset, confirmPasswordReset } from '../../api/authApi';
import { errorMessage } from '../../api/errorMessage';
import { useAuth } from '../../context/authSession';
import './login.css';
import './reset-password.css';

export default function ResetPasswordPage() {
  const [email, setEmail] = useState('');
  const [step, setStep] = useState('email');
  const [otp, setOtp] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [seconds, setSeconds] = useState(0);
  const cooldown = useRef(0);
  const pending = useRef(null);
  const navigate = useNavigate();
  const { logout } = useAuth();

  useEffect(() => () => pending.current?.abort(), []);
  useEffect(() => {
    if (step !== 'code') return;
    const timer = setInterval(() => setSeconds(Math.max(0, Math.ceil((cooldown.current - Date.now()) / 1000))), 1000);
    return () => clearInterval(timer);
  }, [step]);

  // Lock immediately with a ref: rapid clicks cannot start duplicate requests.
  async function run(action) {
    if (pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    setError('');
    try { await action(controller.signal); }
    catch (failure) { if (!controller.signal.aborted) setError(errorMessage(failure)); }
    finally {
      if (!controller.signal.aborted) { pending.current = null; setBusy(false); }
    }
  }

  function sendCode() {
    return run(async signal => {
      const normalized = email.trim().toLowerCase();
      const result = await requestPasswordReset({ email: normalized }, signal);
      if (signal.aborted) return;
      setEmail(normalized);
      setOtp('');
      setNotice(result.message);
      const resendSeconds = Math.max(0, Number(result.resendAfterSeconds) || 0);
      cooldown.current = Date.now() + resendSeconds * 1000;
      setSeconds(resendSeconds);
      setStep('code');
    });
  }

  function resetPassword() {
    if (Array.from(newPassword).length < 12 || new TextEncoder().encode(newPassword).length > 72) {
      return setError('Use at least 12 characters and at most 72 UTF-8 bytes.');
    }
    if (newPassword !== confirmPassword) return setError('Passwords do not match.');
    return run(async signal => {
      await confirmPasswordReset({ email, otp, newPassword, confirmPassword }, signal);
      if (signal.aborted) return;
      setOtp(''); setNewPassword(''); setConfirmPassword('');
      logout();
      navigate('/login', { replace: true, state: { passwordReset: true } });
    });
  }

  function changeEmail() {
    setStep('email'); setOtp(''); setNewPassword(''); setConfirmPassword('');
    setNotice(''); setError('');
  }

  return (
    <main className="admin-login commandos-login commandos-reset">
      <div className="login-layout">
      <aside className="login-overview" aria-label="Account recovery steps">
        <div className="login-brand"><GraduationCap size={30} aria-hidden="true" /><span><strong>Commandos</strong><span>University scheduling</span></span></div>
        <div className="login-introduction">
          <h2>Get back to your <br />academic workspace.</h2>
          <p>Recover access with your university email.</p>
          <ol className="reset-progress">
            <li aria-current={step === 'email' ? 'step' : undefined} className={step === 'email' ? 'is-current' : 'is-complete'}><Mail size={22} aria-hidden="true" /><span><strong>Request your code</strong><span>Send a one-time code to your GUC email.</span></span></li>
            <li aria-current={step === 'code' ? 'step' : undefined} className={step === 'code' ? 'is-current' : ''}><KeyRound size={22} aria-hidden="true" /><span><strong>Verify and reset</strong><span>Enter the code and choose a new password.</span></span></li>
          </ol>
        </div>
        <p className="login-overview-footer">Use the same GUC email you sign in with.</p>
      </aside>
      <section className="login-form-panel" aria-labelledby="reset-password-title">
      <div className="login-card">
        <Link className="reset-back-link" to="/login"><ArrowLeft size={16} aria-hidden="true" />Back to sign in</Link>
        <h1 id="reset-password-title">{step === 'email' ? 'Reset your password' : 'Set a new password'}</h1>
        <p className="login-description">{step === 'email' ? 'We’ll send a one-time code to your GUC email.' : `Check ${email} for a code. Codes expire after 10 minutes.`}</p>
        {notice && <p className="reset-notice" role="status">{notice}</p>}
        <form aria-busy={busy} onSubmit={event => { event.preventDefault(); if (step === 'email') sendCode(); else resetPassword(); }}>
          <fieldset disabled={busy}>
            {step === 'email' ? (
              <label>GUC email
                <input type="email" autoComplete="username" autoCapitalize="none" spellCheck={false} maxLength={254} value={email} onChange={event => setEmail(event.target.value)} required />
              </label>
            ) : <>
              <label>Six-digit code
                <input type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} value={otp} onChange={event => setOtp(event.target.value)} required />
              </label>
              <label>New password
                <input type="password" autoComplete="new-password" maxLength={72} value={newPassword} onChange={event => setNewPassword(event.target.value)} required aria-describedby="password-policy" />
              </label>
              <label>Confirm new password
                <input type="password" autoComplete="new-password" maxLength={72} value={confirmPassword} onChange={event => setConfirmPassword(event.target.value)} required />
              </label>
              <p id="password-policy" className="login-help">Use at least 12 characters. Maximum: 72 UTF-8 bytes; some characters use more than one byte. Spaces are allowed.</p>
            </>}
          </fieldset>
          {error && <p className="form-error" role="alert">{error}</p>}
          <button type="submit" className="primary" disabled={busy}>{busy ? 'Please wait…' : step === 'email' ? 'Send reset code' : 'Reset password'}</button>
        </form>
        {step === 'code' && <div className="reset-actions">
          <button type="button" className="secondary" disabled={busy || seconds > 0} onClick={sendCode}>{seconds > 0 ? `Resend code in ${seconds}s` : 'Resend code'}</button>
          <button type="button" className="secondary" disabled={busy} onClick={changeEmail}>Change email</button>
        </div>}
      </div>
      </section>
      </div>
    </main>
  );
}
