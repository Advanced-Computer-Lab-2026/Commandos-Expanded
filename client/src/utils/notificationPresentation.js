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
export function notificationAction(item) {
  if (!item.actionLink?.startsWith('/') || item.actionLink.startsWith('//') || item.actionLink.includes('\\')) return null;
  return ({ 'Exit Exam': 'View exit-exam request', 'Graduation Plan': 'View graduation plan',
    'Extra Hours': 'View extra-hours request', 'Mandatory Removal': 'View course-removal request',
    'Slot Change': 'View slot-change request', 'Schedule Swap': 'View schedule swap',
    'Schedule Review': 'View schedule review', 'Payment Confirmation': 'View payment',
    'Financial Reversal': 'View reversal request', 'Advisor Assignment': 'View advisor assignment',
  })[item.category] || 'View update';
}
