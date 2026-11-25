import { useAuth } from '../../context/authSession';
import { Link, useLocation } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import './studentActionGroups.css';

export function StudentAction({ title, description, icon, primary = false, to, state, onClick, disabled, ariaDescribedby }) {
  const { pathname } = useLocation();
  const recordPath = /^\/(advisor|coordinator|admin)\/(advising-students|students)\/[^/]+$/.test(pathname) ? pathname : null;
  const actionState = recordPath ? { ...state, studentAction: { recordPath, label: title } } : state;
  const content = <>{icon}<span className="student-action-copy"><strong>{title}</strong><span>{description}</span></span><ChevronRight size={18} className="student-action-arrow" aria-hidden="true" /></>;
  const className = `student-action-row${primary ? ' student-action-row--primary' : ''}`;
  return to ? <Link className={className} to={to} state={actionState}>{content}</Link>
    : <button type="button" className={className} onClick={onClick} disabled={disabled} aria-describedby={ariaDescribedby}>{content}</button>;
}

export function StudentActionGroup({ title, children }) {
  return <section className="student-action-group" aria-label={title}><h3>{title}</h3><div>{children}</div></section>;
}

export default function StudentActionGroups({ children }) {
  const { user } = useAuth();
  return <section className="student-suggested-actions student-grouped-actions" aria-label="Suggested actions">
    {user?.role !== 'Coordinator' && <h2>Suggested actions</h2>}
    <div className="student-action-groups">{children}</div>
  </section>;
}
