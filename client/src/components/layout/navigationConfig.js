// Keep the editorial navigation connected to existing protected application routes.
const studentAcademics = [
  ['Overview', '/student/dashboard', 'House'], ['My schedule', '/student/schedule', 'CalendarDays'],
  ['Registered courses', '/student/registered-courses', 'BookOpen'],
  ['Academic future simulator', '/student/future-simulator', 'Layers'],
];
export const ROLE_NAV = {
  Administrator: [
    { group: 'Administration', items: [['Academic terms', '/admin/academic-terms', 'CalendarDays'], ['Course catalogue', '/admin/course-catalogue', 'BookOpen'], ['Course offerings', '/admin/course-offerings', 'Layers'], ['User accounts', '/admin/users', 'Users']] },
    { group: 'Records', items: [['Students', '/admin/students', 'Users'], ['Schedule audit', '/admin/schedule-audit', 'FileClock'], ['Financial records', '/admin/financial-records', 'Wallet']] },
  ],
  Coordinator: [
    { group: 'Workspace', items: [['Review queue', '/coordinator/pending-work', 'Inbox'], ['Students', '/coordinator/students', 'Users'], ['Advising meetings', '/coordinator/meetings', 'CalendarDays']] },
    { group: 'Decisions', items: [['Graduation plans', '/coordinator/graduation-plans', 'Layers'], ['Course removal requests', '/coordinator/mandatory-removal-requests', 'FileText'], ['Slot changes', '/coordinator/slot-changes', 'ArrowLeftRight'], ['Extra-hours requests', '/coordinator/extra-hours-requests', 'Wallet']] },
    { group: 'Planning & records', items: [['Advisors', '/coordinator/advisors', 'Users'], ['Advisor assignments', '/coordinator/student-advisors', 'UserRoundCheck'], ['Schedule templates', '/coordinator/schedule-templates', 'CalendarDays'], ['Schedule audit', '/coordinator/schedule-audit', 'FileClock']] },
  ],
  Advisor: [
    { group: 'Workspace', items: [['Advising students', '/advisor/advising-students', 'Users'], ['Advising meetings', '/advisor/meetings', 'CalendarDays'], ['Drop requests', '/advisor/drop-requests', 'FileText'], ['Slot changes', '/advisor/slot-changes', 'ArrowLeftRight']] },
    { group: 'Academic planning', items: [['Graduation plans', '/advisor/graduation-plans/drafts', 'Layers'], ['Exit-exam request', '/advisor/exit-exams', 'FileText']] },
  ],
  'Normal Student': [{ group: 'My academics', items: [...studentAcademics, ['Schedule swaps', '/student/swap', 'ArrowLeftRight'],
    ['Extra-hours payment', '/student/extra-hours-payment', 'Wallet']] }],
  'Advising Student': [
    { group: 'My academics', items: [...studentAcademics.filter(([, path]) => path !== '/student/dashboard'), ['Advising meetings', '/student/meetings', 'CalendarDays'], ['Scheduling preferences', '/student/preferences', 'FileText'], ['Slot change request', '/student/request-slot-change', 'ArrowLeftRight']] },
    { group: 'My progress', items: [['Graduation plan & exit exams', '/student/graduation-plan', 'Layers'], ['Academic history', '/student/history', 'FileClock'], ['Transcript', '/student/transcript', 'FileText'], ['Extra-hours payment', '/student/extra-hours-payment', 'Wallet']] },
  ],
};

// Alternate student routes and nested workspaces share explicit navigation parents.
export function workspaceNavigation(role, pathname, search = '', state = null) {
  const items = (ROLE_NAV[role] || []).flatMap(group => group.items);
  if (role === 'Advising Student' && pathname === '/student/transcript') return {sectionPath:'/student/transcript', crumbs:[{label:'Academic history',to:'/student/history'},{label:'Transcript'}]};
  if (pathname === '/notifications') return { sectionPath:null, crumbs:[{label:'Notifications'}] };
  if (/^\/(admin|coordinator|advisor|student)\/profile$/.test(pathname)) return { sectionPath:null, crumbs:[{label:'Profile'}] };
  const query = new URLSearchParams(search);
  const actionContext = state?.studentAction;
  if (['Advisor', 'Coordinator', 'Administrator'].includes(role) && actionContext?.recordPath) {
    const sectionPath = role === 'Advisor' ? '/advisor/advising-students' : role === 'Administrator' ? '/admin/students' : '/coordinator/students';
    return { sectionPath, crumbs: [{ label: role === 'Advisor' ? 'Advising students' : 'Students', to: sectionPath },
      { label: 'Student record', to: actionContext.recordPath }, { label: actionContext.label }] };
  }
  if (role === 'Coordinator' && pathname === '/coordinator/schedule-audit' && query.get('studentId')) {
    return {sectionPath:'/coordinator/students', crumbs:[{label:'Students',to:'/coordinator/students'},
      {label:'Student record',to:`/coordinator/students/${query.get('studentId')}`},{label:'Schedule Processing History'}]};
  }
  const student = pathname.match(/^\/(admin|coordinator|advisor)\/(?:advising-students|students)\/([^/]+)(?:\/(history|transcript|schedule|draft))?$/);
  if (student) {
    const [, prefix, id, leaf] = student;
    const sectionPath = prefix === 'advisor' ? '/advisor/advising-students' : `/${prefix}/students`;
    const recordPath = `${sectionPath}/${id}`;
    const crumbs = [{label:prefix === 'advisor' ? 'Advising students' : 'Students',to:sectionPath}];
    const viewLabel = ({information:'View Student Information',courses:'Select Schedule Courses','extra-hours':'View Extra-Hours Requests'})[query.get('view')];
    if (!leaf && viewLabel) crumbs.push({label:'Student record',to:recordPath},{label:viewLabel});
    else if (leaf) crumbs.push({label:'Student record',to:recordPath},{label:({history:'View Academic History',transcript:'View Transcript',schedule:'View Schedule',draft:'Open Draft Schedule'})[leaf]});
    else crumbs.push({label:'Student record'});
    return {sectionPath,crumbs};
  }
  const selected = items.filter(([,path]) => pathname === path || pathname.startsWith(`${path}/`)).sort((a,b)=>b[1].length-a[1].length)[0];
  if (!selected) return {sectionPath:null,crumbs:[{label:'Workspace'}]};
  const [label,sectionPath] = selected;
  if (pathname === sectionPath) return {sectionPath,crumbs:[{label}]};
  const suffix = pathname.slice(sectionPath.length);
  if (sectionPath.endsWith('/schedule-templates') && /^\/[^/]+\/edit$/.test(suffix)) return {sectionPath,crumbs:[{label,to:sectionPath},{label:'Edit template'}]};
  if (sectionPath.endsWith('/extra-hours-requests') && suffix.startsWith('/financial-records')) {
    const crumbs=[{label,to:sectionPath},{label:'Financial records'}];
    if (suffix !== '/financial-records') { crumbs[1].to=sectionPath+'/financial-records'; crumbs.push({label:'Financial record'}); }
    return {sectionPath,crumbs};
  }
  return {sectionPath,crumbs:[{label,to:sectionPath,state:state?.queueState},{label:suffix === '/new' ? 'Create offering' : suffix.startsWith('/edit/') ? 'Edit offering' : suffix === '/drafts' ? 'Plan builder' : 'Details'}]};
}
