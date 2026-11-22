import { useContext } from 'react';
import { AuthContext } from '../../context/authSession';
import { ArrowLeft } from 'lucide-react';
import { Link } from 'react-router-dom';
export function ReturnLink({ to, children, state }) {
  const auth = useContext(AuthContext);
  if (['Administrator', 'Coordinator', 'Advisor', 'Advising Student'].includes(auth?.user?.role)) return null;
  return <Link to={to} state={state} className="portal-return"><ArrowLeft size={15} aria-hidden="true" />{children}</Link>;
}
export default function PageHeader({ eyebrow, title, description, actions, back }) {
  return <>{back}<div className="page-heading portal-page-heading"><div>{eyebrow && <p className="eyebrow">{eyebrow}</p>}<h1>{title}</h1>{description && <p>{description}</p>}</div>{actions && <div className="portal-page-actions">{actions}</div>}</div></>;
}
