import { Children, cloneElement, isValidElement } from 'react';
import { Link, useNavigate } from 'react-router-dom';

export default function ClickableRow({ to, state, onOpen, label, children, className = '', disabled = false, ...props }) {
  const navigate = useNavigate();
  const open = () => { if (!disabled) { if (onOpen) onOpen(); else navigate(to, { state }); } };
  const cells = Children.toArray(children);
  const first = cells.findIndex(child => isValidElement(child) && child.type === 'td');
  if (first >= 0 && !disabled) cells[first] = cloneElement(cells[first], {}, <>{cells[first].props.children}{onOpen
    ? <button type="button" className="sr-only row-primary-action" onClick={open}>{label || 'Open record'}</button>
    : <Link className="sr-only row-primary-action" to={to} state={state}>{label || 'Open record'}</Link>}</>);
  return <tr {...props} className={`clickable-row ${className}`} tabIndex={-1} aria-label={label}
    onClick={event => { if (!event.target.closest('a,button,input,select,textarea,summary,[role=button]') && !window.getSelection()?.toString()) open(); }}
    onKeyDown={event => { if (event.target === event.currentTarget && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); open(); } }}>
    {cells}
  </tr>;
}
