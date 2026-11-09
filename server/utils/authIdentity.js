const STUDENT_ROLES = new Set(['Normal Student', 'Advising Student']);
const STAFF_ROLES = new Set(['Advisor', 'Coordinator', 'Administrator']);

export function hasValidLoginIdentity(user) {
  const domain = STUDENT_ROLES.has(user.role) ? 'student.guc.edu.eg'
    : STAFF_ROLES.has(user.role) ? 'guc.edu.eg' : null;
  if (!domain || typeof user.email !== 'string') return false;
  const parts = user.email.toLowerCase().split('@');
  if (parts.length !== 2) return false;
  const [local, actualDomain] = parts;
  // Validate local part contains only allowed characters
  if (!/^[a-z0-9._%+-]+$/i.test(local)) return false;
  return actualDomain === domain;
}

export function sessionUser(user) {
  return { _id: user._id, fullName: user.fullName, email: user.email, role: user.role, isActive: user.isActive };
}

// Roster removal revokes advising access independently of administrator account status.
export function hasAccountAccess(user) {
  return Boolean(user?.isActive) && hasValidLoginIdentity(user)
    && !(user.role === 'Advisor' && user.isAdvisingActive === false);
}
