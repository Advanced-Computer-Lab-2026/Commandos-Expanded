import { useEffect, useLayoutEffect, useState, useRef } from 'react';
import { NavLink, Outlet, useLocation, Link } from 'react-router-dom';
import { House, Inbox, Users, CalendarDays, Layers, UserRoundCheck, Wallet, BookOpen, ArrowLeftRight, User, FileClock, FileText, Menu, X, LogOut, ChevronRight } from 'lucide-react';
import { useAuth, profileForRole, homeForRole } from '../../context/authSession';
import NotificationBell from '../common/NotificationBell';
import { ROLE_NAV, workspaceNavigation } from './navigationConfig';
import './appShell.css';
import { containDialogFocus } from './dialogFocus';
import { useNotificationTarget } from './useNotificationTarget';

const ICONS = { House, Inbox, Users, CalendarDays, Layers, UserRoundCheck, Wallet, BookOpen, ArrowLeftRight, User, FileClock, FileText };

export default function AppShell() {
  const { user, logout } = useAuth();
  const { pathname } = useLocation();
  const [expanded, setExpanded] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [openGroup, setOpenGroup] = useState(null);
  const trigger = useRef(null);
  const closeButton = useRef(null);
  const topbarToggle = useRef(null);
  useEffect(() => { if (menuOpen) closeButton.current?.focus(); }, [menuOpen]);
  useEffect(() => { if (expanded) topbarToggle.current?.focus(); }, [expanded]);
  useNotificationTarget();
  const groups = ROLE_NAV[user?.role] ?? [];
  const navigation = workspaceNavigation(user?.role, pathname);
  useLayoutEffect(() => {
    if (!user) return;
    const activeGroup = groups.find(group => group.items.some(([, path]) => navigation.sectionPath === path))?.group;
    setOpenGroup(activeGroup ?? groups[0]?.group ?? null);
  }, [user?.role, navigation.sectionPath]);
  if (!user) return null;
  const activeGroup = groups.find(group => group.items.some(([, path]) => navigation.sectionPath === path))?.group ?? groups[0]?.group ?? null;
  const name = user.fullName || user.role;
  const initials = name.split(' ').filter(Boolean).slice(0, 2).map(word => word[0]).join('');
  const closeMenu = () => { setMenuOpen(false); trigger.current?.focus(); };
  // One square button hides or shows the sidebar. It sits beside the brand name, and moves to the top bar while the sidebar is hidden.
  const sidebarToggle = (ref) => <button ref={ref} type="button" className="workspace-expand" aria-label={expanded ? 'Show navigation' : 'Hide navigation'} title={expanded ? 'Show navigation' : 'Hide navigation'} aria-expanded={!expanded} aria-controls="workspace-navigation" onClick={() => { if (expanded) { setOpenGroup(activeGroup); setExpanded(false); } else setExpanded(true); }}><Menu size={18} aria-hidden="true" /></button>;
  return <div className={`admin-shell coordinator-shell ed-shell ${expanded ? 'is-workspace-expanded' : ''}`} onKeyDown={event => { if (event.key === 'Escape' && menuOpen) closeMenu(); }}>
    <a className="ed-skip" href="#main">Skip to main content</a>
    <button ref={trigger} className="ed-mobile-trigger" type="button" aria-label="Open navigation" aria-expanded={menuOpen} aria-controls="workspace-navigation" onClick={() => setMenuOpen(true)}><Menu /></button>
    {menuOpen && <button className="ed-scrim" aria-label="Close navigation" onClick={closeMenu} />}
    <aside id="workspace-navigation" className={`ed-sidebar ${menuOpen ? 'is-open' : ''}`} aria-label="Primary navigation" onKeyDown={event => { if (menuOpen) containDialogFocus(event); }}>
      <div className="ed-brand"><Link to="/" className="ed-brand-link"><span className="ed-mark">C.</span><span><b>Commandos</b><small>Academic workspace</small></span></Link>{sidebarToggle()}<button ref={closeButton} className="ed-close" aria-label="Close navigation" onClick={closeMenu}><X /></button></div>
      <p className="ed-campus">— &nbsp; University portal</p>
      <nav className="ed-navigation" aria-label={`${user.role} navigation`}>
        {groups.map(group => { const GroupIcon = ICONS[group.items[0]?.[2]] || Layers; return <section key={group.group} className="ed-nav-group"><button type="button" className="ed-group-label" aria-label={`${group.group} navigation`} aria-expanded={openGroup === group.group} onClick={() => { const collapsing = openGroup === group.group; setOpenGroup(collapsing ? null : group.group); if (collapsing) { if (window.matchMedia('(max-width: 760px)').matches) closeMenu(); else setExpanded(true); } }}><GroupIcon className="ed-group-icon" size={19} aria-hidden="true" /><span className="ed-group-name">{group.group}</span><span className="ed-group-indicator" aria-hidden="true">{openGroup === group.group ? '−' : '+'}</span></button>
          {openGroup === group.group && <div className="ed-nav-group-items">{group.items.map(([label, path, iconName]) => { const Icon = ICONS[iconName]; return <NavLink key={path} to={path} onClick={() => setMenuOpen(false)} className={({isActive}) => `ed-nav-link ${isActive || navigation.sectionPath === path ? 'is-active' : ''}`}><Icon size={17} aria-hidden="true" /><span>{label}</span></NavLink>; })}</div>}
        </section>; })}
      </nav>
      <div className="ed-user"><Link className="ed-identity" to={profileForRole(user.role)} aria-label={`View profile of ${name}`}><span className="ed-avatar">{initials}</span><span className="ed-identity-text"><strong>{name}</strong><small>{user.role}</small></span><ChevronRight className="ed-identity-chevron" size={16} aria-hidden="true" /></Link><button type="button" className="ed-signout" aria-label="Sign out" onClick={() => { const event = new CustomEvent('workspace:leave',{cancelable:true,detail:()=>logout()}); if(window.dispatchEvent(event))logout(); }}><LogOut size={15} aria-hidden="true" /> Sign out</button></div>
    </aside>
    <div className="ed-content">
      <header className="ed-topbar"><div className="ed-topbar-start">{expanded && sidebarToggle(topbarToggle)}<nav className="ed-breadcrumb" aria-label="Breadcrumb"><Link to={homeForRole(user.role)}>Workspace</Link><span>/</span>{navigation.crumbs.map((crumb,index) => <span className="ed-crumb" key={`${crumb.label}-${index}`}>{index > 0 && <span aria-hidden="true">/</span>}{crumb.to ? <Link to={crumb.to}>{crumb.label}</Link> : <strong aria-current="page">{crumb.label}</strong>}</span>)}</nav></div><div className="ed-top-actions"><NotificationBell /><Link className="ed-avatar" aria-label="View profile" to={profileForRole(user.role)}>{initials}</Link></div></header>
      <main id="main" className="ed-main" tabIndex={-1}><Outlet context={{user}} /></main>
    </div>
  </div>;
}
