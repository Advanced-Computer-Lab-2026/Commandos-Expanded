import { useEffect, useState, useRef } from 'react';
import { NavLink, Outlet, useLocation, Link } from 'react-router-dom';
import { House, Inbox, Users, CalendarDays, Layers, UserRoundCheck, Wallet, BookOpen, ArrowLeftRight, User, FileClock, FileText, Menu, X, LogOut } from 'lucide-react';
import { useAuth, profileForRole, homeForRole } from '../../context/authSession';
import AdvisingChat from '../chat/AdvisingChat';
import NotificationBell from '../common/NotificationBell';
import { ROLE_NAV, workspaceNavigation } from './navigationConfig';
import './appShell.css';
import './staffSearch.css';
import { containDialogFocus } from './dialogFocus';
import { useNotificationTarget } from './useNotificationTarget';

const ICONS = { House, Inbox, Users, CalendarDays, Layers, UserRoundCheck, Wallet, BookOpen, ArrowLeftRight, User, FileClock, FileText };

export default function AppShell() {
  const { user, logout } = useAuth();
  const { pathname, search, state } = useLocation();
  const [expanded, setExpanded] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const trigger = useRef(null);
  const closeButton = useRef(null);
  useEffect(() => { if (menuOpen) closeButton.current?.focus(); }, [menuOpen]);
  useNotificationTarget();
  if (!user) return null;
  const groups = ROLE_NAV[user.role] ?? [];
  const navigation = workspaceNavigation(user.role, pathname, search, state);
  const isStudent = ['Normal Student', 'Advising Student'].includes(user.role);
  const crumbs = isStudent && pathname === homeForRole(user.role) ? [] : navigation.crumbs;
  const name = user.fullName || user.role;
  const initials = name.split(' ').filter(Boolean).slice(0, 2).map(word => word[0]).join('');
  const closeMenu = () => { setMenuOpen(false); trigger.current?.focus(); };
  // One square button hides or shows the sidebar. It sits beside the brand name, and moves to the top bar while the sidebar is hidden.
  const sidebarToggle = <button type="button" className="workspace-expand" aria-label={expanded ? 'Show navigation' : 'Hide navigation'} title={expanded ? 'Show navigation' : 'Hide navigation'} aria-expanded={!expanded} aria-controls="workspace-navigation" onClick={() => setExpanded(value => !value)}><Menu size={18} aria-hidden="true" /></button>;
  return <div className={`admin-shell coordinator-shell ed-shell ${expanded ? 'is-workspace-expanded' : ''}`} data-workspace-role={user.role} onKeyDown={event => { if (event.key === 'Escape' && menuOpen) closeMenu(); }}>
    <a className="ed-skip" href="#main">Skip to main content</a>
    <button ref={trigger} className="ed-mobile-trigger" type="button" aria-label="Open navigation" aria-expanded={menuOpen} aria-controls="workspace-navigation" onClick={() => setMenuOpen(true)}><Menu /></button>
    {menuOpen && <button className="ed-scrim" aria-label="Close navigation" onClick={closeMenu} />}
    <aside id="workspace-navigation" className={`ed-sidebar ${menuOpen ? 'is-open' : ''}`} aria-label="Primary navigation" onKeyDown={event => { if (menuOpen) containDialogFocus(event); }}>
      <div className="ed-brand"><Link to="/" className="ed-brand-link"><span className="ed-mark">C.</span><span><b>Commandos</b><small>Academic workspace</small></span></Link>{sidebarToggle}<button ref={closeButton} className="ed-close" aria-label="Close navigation" onClick={closeMenu}><X /></button></div>
      <nav className="ed-navigation" aria-label={`${user.role} navigation`}>
        {groups.map(group => <section key={group.group}><p className="ed-group-label">{group.group}</p>
          {group.items.map(([label, path, iconName]) => { const Icon = ICONS[iconName]; return <NavLink key={path} to={path} onClick={() => setMenuOpen(false)} className={({isActive}) => `ed-nav-link ${isActive || navigation.sectionPath === path ? 'is-active' : ''}`}><Icon size={17} aria-hidden="true" /><span>{label}</span></NavLink>; })}
        </section>)}
      </nav>
      <div className="ed-user"><div className="ed-identity"><span className="ed-avatar">{initials}</span><span className="ed-identity-text"><strong>{name}</strong><small>{user.role}</small></span></div><button type="button" className="ed-signout" onClick={() => { const event = new CustomEvent('workspace:leave',{cancelable:true,detail:()=>logout()}); if(window.dispatchEvent(event))logout(); }}><LogOut size={15} aria-hidden="true" /> Sign out</button></div>
    </aside>
    <div className="ed-content">
      <header className="ed-topbar"><div className="ed-topbar-start">{expanded && sidebarToggle}<nav className="ed-breadcrumb" aria-label="Breadcrumb"><Link to={homeForRole(user.role)}>{isStudent ? 'My profile' : 'Workspace'}</Link>{crumbs.length > 0 && <span>/</span>}{crumbs.map((crumb,index) => <span className="ed-crumb" key={`${crumb.label}-${index}`}>{index > 0 && <span aria-hidden="true">/</span>}{crumb.to ? <Link to={crumb.to} state={crumb.state}>{crumb.label}</Link> : <strong aria-current="page">{crumb.label}</strong>}</span>)}</nav></div><div className="ed-top-actions">{user.role === 'Advising Student' && <Link className="ed-wallet-link" to="/student/wallet" aria-label="Wallet" title="Wallet"><Wallet size={20} aria-hidden="true" /></Link>}{['Advisor', 'Advising Student'].includes(user.role) && <AdvisingChat key={user._id} user={user} />}<NotificationBell /><Link className="ed-avatar" aria-label="View profile" to={profileForRole(user.role)}>{initials}</Link></div></header>
      <main id="main" className="ed-main" tabIndex={-1}><Outlet context={{user}} /></main>
    </div>
  </div>;
}
