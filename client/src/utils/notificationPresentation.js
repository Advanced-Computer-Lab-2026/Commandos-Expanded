// Only remove an exact repeated event suffix. Preserve unfamiliar/legacy messages.
export function notificationSummary(item) {
  const message = item.message || '';
  const separator = message.indexOf(': ');
  const normalize = text => text.trim().replace(/[.!]$/, '').toLocaleLowerCase();
  if (separator > 0 && normalize(message.slice(separator + 2)) === normalize(item.title || '')) {
    return message.slice(0, separator);
  }
  return normalize(message) === normalize(item.title || '') ? '' : message;
}
// Ids of the page sections a notification refers to, most specific first. The first id present on the destination page
// wins, so the same category can point at the student's section or the staff member's equivalent section.
export function notificationSections(item) {
  const title = (item.title || '').toLowerCase();
  switch (item.category) {
    case 'Schedule Swap': return [title.includes('available') ? 'open-swap-requests-heading' : 'my-swap-requests-heading'];
    case 'Schedule Review': case 'Schedule Processed': return ['schedule-timetable'];
    case 'Slot Change': return ['my-slot-change-requests-heading', 'slot-change-results'];
    case 'Extra Hours': return ['extra-hours-requests', 'extra-hours-queue'];
    case 'Payment Confirmation': case 'Deferred Charge': return ['financial-history-heading'];
    case 'Financial Reversal': return ['financial-history-heading', 'financial-record-results'];
    case 'Refund': return ['wallet-transactions'];
    case 'Graduation Plan': return ['accepted-plans-heading', 'graduation-plan-results'];
    case 'Exit Exam': return ['exit-exam-status-heading', 'exit-exam-requests'];
    case 'Mandatory Removal': return ['mandatory-removal-requests'];
    case 'Advisor Assignment': case 'Deadline Reminder': return ['advising-record-title', 'student-directory-results'];
    case 'Advising Meeting': return ['meeting-appointments'];
    default: return [];
  }
}
export function notificationDestination(item) {
  const path = item.actionLink;
  if (!path?.startsWith('/') || path.startsWith('//') || path.includes('\\')) return null;
  // Older cancellation notifications have only the meeting page path.
  if (item.category === 'Advising Meeting' && /meeting cancelled/i.test(item.title || '')
    && ['/student/meetings', '/advisor/meetings'].includes(path)) return `${path}?status=Cancelled`;
  return path;
}

export function notificationAction(item) {
  if (!notificationDestination(item)) return null;
  return ({ 'Exit Exam': 'View exit-exam request', 'Graduation Plan': 'View graduation plan',
    'Extra Hours': 'View extra-hours request', 'Mandatory Removal': 'View course-removal request',
    'Slot Change': 'View slot-change request', 'Schedule Swap': 'View schedule swap',
    'Schedule Review': 'View schedule review', 'Payment Confirmation': 'View payment',
    'Financial Reversal': 'View reversal request', 'Advisor Assignment': 'View advisor assignment',
    'Deadline Reminder': 'View open advising schedules', 'Advising Chat': 'Open conversation', 'Advising Meeting': 'View advising meeting',
  })[item.category] || 'View update';
}
