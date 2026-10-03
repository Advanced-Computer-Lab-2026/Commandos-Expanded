import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import AdminLayout from './components/admin/AdminLayout';
import AcademicTermsPage from './pages/admin/AcademicTermsPage';
import CourseCataloguePage from './pages/admin/CourseCataloguePage';
import LoginPage from './pages/auth/LoginPage';
import './components/admin/admin.css';

import CoordinatorLayout from './components/coordinator/CoordinatorLayout';
import StudentDirectoryPage from './pages/coordinator/StudentDirectoryPage';
import StudentDetailPage from './pages/coordinator/StudentDetailPage';
import AdvisorManagementPage from './pages/coordinator/AdvisorManagementPage';
import StudentAdvisorManagementPage from './pages/coordinator/StudentAdvisorManagementPage';

import AdvisorDashboard from './pages/advisor/AdvisorDashboard';
import AdvisingStudentListPage from './pages/advisor/AdvisingStudentListPage';
import AcademicHistoryPage from './pages/academic/AcademicHistoryPage';
import StudentDashboard from './pages/student/StudentDashboard';
import ProfilePage from './pages/profile/ProfilePage';
import AccountPage from './pages/auth/AccountPage';

function ProfileRedirect() {
  const token = localStorage.getItem('token');
  if (!token) return <Navigate to="/login" replace />;

  try {
    const payload = JSON.parse(atob(token.split('.')[1]));
    switch (payload.role) {
      case 'Coordinator':
        return <Navigate to="/coordinator/profile" replace />;
      case 'Advisor':
        return <Navigate to="/advisor/profile" replace />;
      case 'Normal Student':
      case 'Advising Student':
        return <Navigate to="/student/profile" replace />;
      default:
        return <Navigate to="/admin/profile" replace />;
    }
  } catch (e) {
    return <Navigate to="/login" replace />;
  }
}

export default function App() {
  return (
    <BrowserRouter>
      <div className="app-container">
        <Routes>
          <Route path="/" element={<Navigate to="/login" replace />} />
          <Route path="/login" element={<LoginPage />} />

          {/* Dynamic Profile Redirect */}
          <Route path="/profile" element={<ProfileRedirect />} />

          {/* Admin Workspace */}
          <Route path="/admin" element={<AdminLayout />}>
            <Route index element={<Navigate to="academic-terms" replace />} />
            <Route path="academic-terms" element={<AcademicTermsPage />} />
            <Route path="course-catalogue" element={<CourseCataloguePage />} />
            <Route path="profile" element={<ProfilePage />} />
            <Route path="students" element={<StudentDirectoryPage basePath="/admin/students" />} />
            <Route path="students/:id" element={<StudentDetailPage basePath="/admin/students" />} />
          </Route>

          {/* Coordinator Workspace */}
          <Route path="/coordinator" element={<CoordinatorLayout />}>
            <Route index element={<Navigate to="students" replace />} />
            <Route path="students" element={<StudentDirectoryPage />} />
            <Route path="students/:id" element={<StudentDetailPage />} />
            <Route path="advisors" element={<AdvisorManagementPage />} />
            <Route path="student-advisors" element={<StudentAdvisorManagementPage />} />
            <Route path="profile" element={<ProfilePage />} />
          </Route>

          {/* Advisor Workspace */}
          <Route path="/advisor" element={<CoordinatorLayout />}>
            <Route index element={<Navigate to="dashboard" replace />} />
            <Route path="dashboard" element={<AdvisorDashboard />} />
            <Route path="students" element={<AdvisingStudentListPage />} />
            <Route path="profile" element={<ProfilePage />} />
          </Route>

          {/* Student Workspace */}
          <Route path="/student" element={<CoordinatorLayout />}>
            <Route index element={<Navigate to="dashboard" replace />} />
            <Route path="dashboard" element={<StudentDashboard />} />
            <Route path="history" element={<AcademicHistoryPage />} />
            <Route path="profile" element={<ProfilePage />} />
          </Route>

          <Route path="/account" element={<Navigate to="/profile" replace />} />
          <Route path="*" element={<Navigate to="/login" replace />} />
        </Routes>
      </div>
    </BrowserRouter>
  );
}
