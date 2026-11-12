import { useEffect, useState, useRef } from 'react';
import { NavLink, Outlet, useLocation, Link } from 'react-router-dom';
import { House, Inbox, Users, CalendarDays, Layers, UserRoundCheck, Wallet, BookOpen, ArrowLeftRight, User, FileClock, FileText, Menu, X, LogOut } from 'lucide-react';
import { useAuth, profileForRole, homeForRole } from '../../context/authSession';
import NotificationBell from '../common/NotificationBell';
import { ROLE_NAV } from './navigationConfig';
import './appShell.css';
import { containDialogFocus } from './dialogFocus';

const ICONS = { House, Inbox, Users, CalendarDays, Layers, UserRoundCheck, Wallet, BookOpen, ArrowLeftRight, User, FileClock, FileText };

export default function AppShell() {
  const { user, logout } = useAuth();
  const { pathname } = useLocation();
  const [expanded, setExpanded] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const trigger = useRef(null);
  const closeButton = useRef(null);
  useEffect(() => { if (menuOpen) closeButton.current?.focus(); }, [menuOpen]);
  if (!user) return null;
  const groups = ROLE_NAV[user.role] ?? [];
  const selected = groups.flatMap(group => group.items).filter(([, path]) => pathname === path || pathname.startsWith(`${path}/`)).sort((a, b) => b[1].length - a[1].length)[0];
  const name = user.fullName || user.role;
  const initials = name.split(' ').filter(Boolean).slice(0, 2).map(word => word[0]).join('');
  const closeMenu = () => { setMenuOpen(false); trigger.current?.focus(); };
  return <div className={`admin-shell coordinator-shell ed-shell ${expanded ? 'is-workspace-expanded' : ''}`} onKeyDown={event => { if (event.key === 'Escape' && menuOpen) closeMenu(); }}>
    <a className="ed-skip" href="#main">Skip to main content</a>
    <button ref={trigger} className="ed-mobile-trigger" type="button" aria-label="Open navigation" aria-expanded={menuOpen} aria-controls="workspace-navigation" onClick={() => setMenuOpen(true)}><Menu /></button>
    {menuOpen && <button className="ed-scrim" aria-label="Close navigation" onClick={closeMenu} />}
    <aside id="workspace-navigation" className={`ed-sidebar ${menuOpen ? 'is-open' : ''}`} aria-label="Primary navigation" onKeyDown={event => { if (menuOpen) containDialogFocus(event); }}>
      <div className="ed-brand"><Link to="/" className="ed-brand-link"><span className="ed-mark">C.</span><span><b>Commandos</b><small>Academic workspace</small></span></Link><button ref={closeButton} className="ed-close" aria-label="Close navigation" onClick={closeMenu}><X /></button></div>
      <p className="ed-campus">— &nbsp; University portal</p>
      <nav className="ed-navigation" aria-label={`${user.role} navigation`}>
        {groups.map(group => <section key={group.group}><p className="ed-group-label">{group.group}</p>
          {group.items.map(([label, path, iconName]) => { const Icon = ICONS[iconName]; return <NavLink key={path} to={path} onClick={() => setMenuOpen(false)} className={({isActive}) => `ed-nav-link ${isActive ? 'is-active' : ''}`}><Icon size={17} aria-hidden="true" /><span>{label}</span></NavLink>; })}
        </section>)}
      </nav>
      <div className="ed-user"><Link className="ed-identity" to={profileForRole(user.role)}><span className="ed-avatar">{initials}</span><span><strong>{name}</strong><small>{user.role}</small></span></Link><button type="button" onClick={() => { const event = new CustomEvent('workspace:leave',{cancelable:true,detail:()=>logout()}); if(window.dispatchEvent(event))logout(); }}><LogOut size={14} /> Sign out</button></div>
    </aside>
    <div className="ed-content">
      <header className="ed-topbar"><nav className="ed-breadcrumb" aria-label="Breadcrumb"><Link to={homeForRole(user.role)}>Workspace</Link><span>/</span>{selected && pathname !== selected[1] && <><Link to={selected[1]}>{selected[0]}</Link><span>/</span></>}<strong>{pathname === '/notifications' ? 'Notifications' : selected && pathname !== selected[1] ? 'Record' : selected?.[0] || 'Overview'}</strong></nav><div className="ed-top-actions"><button type="button" className="workspace-expand" aria-pressed={expanded} onClick={() => setExpanded(value => !value)}>{expanded ? 'Show navigation' : 'Expand workspace'}</button><span>{user.role}</span><NotificationBell /><Link className="ed-avatar" aria-label="View profile" to={profileForRole(user.role)}>{initials}</Link></div></header>
      <main id="main" className="ed-main" tabIndex={-1}><Outlet context={{user}} /></main>
    </div>
  </div>;
}
