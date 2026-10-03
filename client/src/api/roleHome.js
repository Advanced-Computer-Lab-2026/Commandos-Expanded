export const roleHome = (role) => {
  switch (role) {
    case 'Administrator':
      return '/admin/academic-terms';
    case 'Coordinator':
      return '/coordinator/students';
    case 'Advisor':
      return '/advisor/dashboard';
    case 'Normal Student':
    case 'Advising Student':
      return '/student/dashboard';
    default:
      return '/profile';
  }
};