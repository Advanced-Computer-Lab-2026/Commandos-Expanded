// Keep the editorial navigation connected to existing protected application routes.
const studentAcademics = [
  ['Overview', '/student/dashboard', 'House'], ['My schedule', '/student/schedule', 'CalendarDays'],
  ['Registered courses', '/student/registered-courses', 'BookOpen'],
];
export const ROLE_NAV = {
  Administrator: [
    { group: 'Administration', items: [['Academic terms', '/admin/academic-terms', 'CalendarDays'], ['Course catalogue', '/admin/course-catalogue', 'BookOpen'], ['Course offerings', '/admin/course-offerings', 'Layers'], ['User accounts', '/admin/users', 'Users']] },
    { group: 'Records', items: [['Students', '/admin/students', 'Users'], ['Schedule audit', '/admin/schedule-audit', 'FileClock'], ['Financial records', '/admin/financial-records', 'Wallet']] },
  ],
  Coordinator: [
    { group: 'Workspace', items: [['Students', '/coordinator/students', 'Users']] },
    { group: 'Decisions', items: [['Graduation plans', '/coordinator/graduation-plans', 'Layers'], ['Exit exams', '/coordinator/exit-exams', 'BookOpen'], ['Course removal requests', '/coordinator/mandatory-removal-requests', 'FileText'], ['Slot changes', '/coordinator/slot-changes', 'ArrowLeftRight'], ['Extra-hours requests', '/coordinator/extra-hours-requests', 'Wallet']] },
    { group: 'Planning & records', items: [['Advisors', '/coordinator/advisors', 'Users'], ['Advisor assignments', '/coordinator/student-advisors', 'UserRoundCheck'], ['Schedule templates', '/coordinator/schedule-templates', 'CalendarDays'], ['Schedule audit', '/coordinator/schedule-audit', 'FileClock']] },
  ],
  Advisor: [
    { group: 'Workspace', items: [['Overview', '/advisor/dashboard', 'House'], ['Advising students', '/advisor/advising-students', 'Users'], ['Slot changes', '/advisor/slot-changes', 'ArrowLeftRight']] },
    { group: 'Academic planning', items: [['Graduation plans', '/advisor/graduation-plans/drafts', 'Layers'], ['Exit-exam request', '/advisor/exit-exams', 'FileText']] },
  ],
  'Normal Student': [{ group: 'My academics', items: [...studentAcademics, ['Course swaps', '/student/swap', 'ArrowLeftRight'], ['Calendar connection', '/student/calendar', 'CalendarDays']] }],
  'Advising Student': [
    { group: 'My academics', items: [...studentAcademics, ['Scheduling preferences', '/student/preferences', 'FileText'], ['Slot change request', '/student/request-slot-change', 'ArrowLeftRight'], ['Calendar connection', '/student/calendar', 'CalendarDays']] },
    { group: 'My progress', items: [['Graduation plan & exit exams', '/student/graduation-plan', 'Layers'], ['Academic history', '/student/history', 'FileClock'], ['Transcript', '/student/transcript', 'FileText'], ['Wallet', '/student/wallet', 'Wallet'], ['Extra-hours payment', '/student/extra-hours-payment', 'Wallet']] },
  ],
};

// Alternate student routes and nested workspaces share explicit navigation parents.
export function workspaceNavigation(role, pathname) {
  const items = (ROLE_NAV[role] || []).flatMap(group => group.items);
  if (pathname === '/student/swap') return { sectionPath: pathname, crumbs: [{ label: 'My schedule', to: '/student/schedule' }, { label: 'Compare course swaps' }] };
  if (pathname === '/student/request-slot-change') return { sectionPath: pathname, crumbs: [{ label: 'My schedule', to: '/student/schedule' }, { label: 'Request slot change' }] };
  if (pathname === '/student/extra-hours-payment') return { sectionPath: pathname, crumbs: [{ label: 'Wallet', to: '/student/wallet' }, { label: 'Extra-hours payment' }] };
  if (pathname === '/notifications') return { sectionPath:null, crumbs:[{label:'Notifications'}] };
  if (/^\/(admin|coordinator|advisor|student)\/profile$/.test(pathname)) return { sectionPath:null, crumbs:[{label:items[0]?.[0] || 'Workspace',to:items[0]?.[1] || '/'},{label:'Profile'}] };
  if (pathname === '/student/transcript') return { sectionPath:'/student/history', crumbs:[{label:'Academic history',to:'/student/history'},{label:'Transcript'}] };
  const student = pathname.match(/^\/(admin|coordinator|advisor)\/(?:advising-students|students)\/([^/]+)(?:\/(history|transcript|schedule|draft))?$/);
  if (student) {
    const [, prefix, id, leaf] = student;
    const sectionPath = prefix === 'advisor' ? '/advisor/advising-students' : `/${prefix}/students`;
    const recordPath = `${sectionPath}/${id}`;
    const crumbs = [{label:prefix === 'advisor' ? 'Advising students' : 'Students',to:sectionPath}];
    if (leaf) crumbs.push({label:'Student record',to:recordPath},{label:({history:'Academic history',transcript:'Transcript',schedule:'Schedule',draft:'Draft schedule'})[leaf]});
    else crumbs.push({label:'Student record'});
    return {sectionPath,crumbs};
  }
  const selected = items.filter(([,path]) => pathname === path || pathname.startsWith(`${path}/`)).sort((a,b)=>b[1].length-a[1].length)[0];
  if (!selected) return {sectionPath:null,crumbs:[{label:'Workspace'}]};
  const [label,sectionPath] = selected;
  if (pathname === sectionPath) return {sectionPath,crumbs:[{label}]};
  const suffix = pathname.slice(sectionPath.length);
  if (sectionPath.endsWith('/extra-hours-requests') && suffix.startsWith('/financial-records')) {
    const crumbs=[{label,to:sectionPath},{label:'Financial records'}];
    if (suffix !== '/financial-records') { crumbs[1].to=sectionPath+'/financial-records'; crumbs.push({label:'Financial record'}); }
    return {sectionPath,crumbs};
  }
  return {sectionPath,crumbs:[{label,to:sectionPath},{label:suffix === '/new' ? 'Create offering' : suffix.startsWith('/edit/') ? 'Edit offering' : suffix === '/drafts' ? 'Plan builder' : 'Details'}]};
}
