import { createContext, useContext } from 'react';

export const AuthContext = createContext(null);

export const roleDestinations = {
  Administrator: '/admin/academic-terms',
  Coordinator: '/coordinator/students',
  Advisor: '/advisor/advising-students',
  'Normal Student': '/student/dashboard',
  'Advising Student': '/student/dashboard',
};

export function homeForRole(role) {
  return roleDestinations[role] || '/login';
}

export function profileForRole(role) {
  if (role === 'Administrator') return '/admin/profile';
  if (role === 'Coordinator') return '/coordinator/profile';
  if (role === 'Advisor') return '/advisor/profile';
  if (role === 'Normal Student' || role === 'Advising Student') return '/student/profile';
  return '/login';
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider');
  return context;
}
