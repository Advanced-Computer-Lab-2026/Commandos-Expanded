import { useEffect, useState, useRef } from 'react';
import { NavLink, Outlet, useLocation, Link, useSearchParams } from 'react-router-dom';
import { House, Inbox, Users, CalendarDays, Layers, UserRoundCheck, Wallet, BookOpen, ArrowLeftRight, User, FileClock, FileText, Menu, X, LogOut, ChevronRight } from 'lucide-react';
import { useAuth, profileForRole, homeForRole } from '../../context/authSession';
import NotificationBell from '../common/NotificationBell';
import { ROLE_NAV, workspaceNavigation } from './navigationConfig';
import './appShell.css';
import { containDialogFocus } from './dialogFocus';
import { useNotificationTarget } from './useNotificationTarget';
import WorkspaceToasts from './WorkspaceToasts';

const ICONS = { House, Inbox, Users, CalendarDays, Layers, UserRoundCheck, Wallet, BookOpen, ArrowLeftRight, User, FileClock, FileText };

export default function AppShell() {
  const { user, logout } = useAuth();
  const { pathname, search, state } = useLocation();
  const [params] = useSearchParams();
  const [expanded, setExpanded] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const trigger = useRef(null);
  const closeButton = useRef(null);
  useEffect(() => { if (menuOpen) closeButton.current?.focus(); }, [menuOpen]);
  useEffect(() => {
    if (!menuOpen) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = previous; };
  }, [menuOpen]);
  useNotificationTarget();
  if (!user) return null;
  const groups = ROLE_NAV[user.role] ?? [];
  const navigation = workspaceNavigation(user.role, pathname);
  if (pathname === '/advisor/graduation-plans/drafts' && params.get('draft')) navigation.crumbs = [{ label: 'Graduation plans', to: '/advisor/graduation-plans/drafts' }, { label: 'Edit plan' }];
  if (/^\/(admin|coordinator)\/schedule-audit$/.test(pathname) && params.get('studentId')) {
    const roster = `/${user.role === 'Administrator' ? 'admin' : 'coordinator'}/students`;
    navigation.crumbs = [{ label: 'Students', to: roster }, { label: 'Student record', to: `${roster}/${encodeURIComponent(params.get('studentId'))}` }, { label: 'Schedule audit' }];
  }
  const home = homeForRole(user.role);
  const crumbs = navigation.crumbs[0]?.to === home ? navigation.crumbs : [{ label: 'Workspace', to: home }, ...navigation.crumbs];
  const crumbTarget = crumb => {
    if (typeof state?.returnTo === 'string' && (state.returnTo === crumb.to || state.returnTo.startsWith(`${crumb.to}?`))) return state.returnTo;
    if (crumb.to?.endsWith('/financial-records')) return { pathname: crumb.to, search };
    if (crumb.to === '/coordinator/students' && typeof state?.returnTo === 'string' && state.returnTo.startsWith('/coordinator/pending-work?')) return state.returnTo;
    return crumb.to;
  };
  const name = user.fullName || user.role;
  const initials = name.split(' ').filter(Boolean).slice(0, 2).map(word => word[0]).join('');
  const closeMenu = () => { setMenuOpen(false); trigger.current?.focus(); };
  // One square button hides or shows the sidebar. It sits beside the brand name, and moves to the top bar while the sidebar is hidden.
  const sidebarToggle = <button type="button" className="workspace-expand" aria-label={expanded ? 'Show navigation' : 'Hide navigation'} title={expanded ? 'Show navigation' : 'Hide navigation'} aria-expanded={!expanded} aria-controls="workspace-navigation" onClick={() => setExpanded(value => !value)}><Menu size={18} aria-hidden="true" /></button>;
  return <div className={`admin-shell coordinator-shell ed-shell lg:h-screen lg:overflow-hidden ${expanded ? 'is-workspace-expanded' : ''}`} onKeyDown={event => { if (event.key === 'Escape' && menuOpen) closeMenu(); }}>
    <a className="ed-skip" href="#main">Skip to main content</a>
    <button ref={trigger} className="ed-mobile-trigger" type="button" aria-label="Open navigation" aria-expanded={menuOpen} aria-controls="workspace-navigation" onClick={() => setMenuOpen(true)}><Menu /></button>
    {menuOpen && <button className="ed-scrim" aria-label="Close navigation" onClick={closeMenu} />}
    <aside id="workspace-navigation" className={`ed-sidebar ${menuOpen ? 'is-open' : ''}`} aria-label="Primary navigation" onKeyDown={event => { if (menuOpen) containDialogFocus(event); }}>
      <div className="ed-brand"><Link to="/" className="ed-brand-link"><span className="ed-mark">C.</span><span><b>Commandos</b><small>Academic workspace</small></span></Link>{sidebarToggle}<button ref={closeButton} className="ed-close" aria-label="Close navigation" onClick={closeMenu}><X /></button></div>
      <p className="ed-campus">— &nbsp; University portal</p>
      <nav className="ed-navigation" aria-label={`${user.role} navigation`}>
        {groups.map(group => <section key={group.group}><p className="ed-group-label">{group.group}</p>
          {group.items.map(([label, path, iconName]) => { const Icon = ICONS[iconName]; return <NavLink key={path} to={path} onClick={() => setMenuOpen(false)} className={({isActive}) => `ed-nav-link ${isActive || navigation.sectionPath === path ? 'is-active' : ''}`}><Icon size={17} aria-hidden="true" /><span>{label}</span></NavLink>; })}
        </section>)}
      </nav>
      <div className="ed-user"><Link className="ed-identity" to={profileForRole(user.role)} aria-label={`View profile of ${name}`}><span className="ed-avatar">{initials}</span><span className="ed-identity-text"><strong>{name}</strong><small>{user.role}</small></span><ChevronRight className="ed-identity-chevron" size={16} aria-hidden="true" /></Link><button type="button" className="ed-signout" onClick={() => { const event = new CustomEvent('workspace:leave',{cancelable:true,detail:()=>logout()}); if(window.dispatchEvent(event))logout(); }}><LogOut size={15} aria-hidden="true" /> Sign out</button></div>
    </aside>
    <div className="ed-content">
      <header className="ed-topbar"><div className="ed-topbar-start">{expanded && sidebarToggle}{navigation.crumbs.some(crumb => crumb.to) ? <nav className="ed-breadcrumb" aria-label="Breadcrumb">{crumbs.map((crumb,index) => <span className="ed-crumb" key={`${crumb.label}-${index}`}>{index > 0 && <span aria-hidden="true">/</span>}{crumb.to ? <Link to={crumbTarget(crumb)} state={state}>{crumb.label}</Link> : <strong aria-current="page">{crumb.label}</strong>}</span>)}</nav> : <strong className="ed-section-title">{navigation.crumbs.at(-1)?.label || 'Workspace'}</strong>}</div><div className="ed-top-actions"><NotificationBell /><Link className="ed-avatar" aria-label="View profile" to={profileForRole(user.role)}>{initials}</Link></div></header>
      <main id="main" className="ed-main" tabIndex={-1}><Outlet context={{user}} /></main>
    </div>
    <WorkspaceToasts />
  </div>;
}
