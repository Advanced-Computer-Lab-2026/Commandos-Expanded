import { useAuth } from '../../context/authSession';

export default function SessionStatus() {
  const { status, error, retrySession, logout } = useAuth();
  return <main className="admin-login"><section className="login-card" aria-busy={status === 'loading'}>
    <h1>{status === 'loading' ? 'Checking your session' : 'Unable to check your session'}</h1>
    {status === 'loading' ? <p role="status">Please wait…</p> : <>
      <p className="form-error" role="alert">{error}</p>
      <div className="session-actions"><button className="primary" onClick={retrySession}>Try again</button>
        <button className="secondary" onClick={() => logout()}>Return to sign in</button></div>
    </>}
  </section></main>;
}
