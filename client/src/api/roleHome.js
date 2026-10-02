export const roleHome = role => role === 'Administrator' ? '/admin/academic-terms' : role === 'Coordinator' ? '/coordinator/students' : '/account';
