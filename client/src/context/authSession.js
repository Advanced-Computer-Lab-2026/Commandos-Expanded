import { createContext, useContext } from 'react';

export const AuthContext = createContext(null);

export const roleDestinations = {
  Administrator: '/admin/academic-terms',
  Coordinator: '/coordinator/advisors',
  Advisor: '/advisor',
  'Normal Student': '/student',
  'Advising Student': '/student',
};

export function homeForRole(role) {
  return roleDestinations[role] || '/login';
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider');
  return context;
}
