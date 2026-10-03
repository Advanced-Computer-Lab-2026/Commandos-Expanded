import { useAuth } from '../../context/authSession';

// Basic landing page for roles whose feature dashboards are still being developed.
export default function AccountHomePage() {
  const { user } = useAuth();
  return <main className="account-home"><section>
    <p className="eyebrow">GUC UNIVERSITY SCHEDULING</p>
    <h1>Welcome, {user.fullName}</h1>
    <p>You are signed in to your GUC account.</p>
    <dl><div><dt>GUC email</dt><dd>{user.email}</dd></div><div><dt>Role</dt><dd>{user.role}</dd></div></dl>
  </section></main>;
}
