import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import AdminLayout from './components/admin/AdminLayout';
import AcademicTermsPage from './pages/admin/AcademicTermsPage';
import CourseCataloguePage from './pages/admin/CourseCataloguePage';
import LoginPage from './pages/auth/LoginPage';
import StudentDetailPage from './pages/coordinator/StudentDetailPage';
import AdvisorManagementPage from './pages/coordinator/AdvisorManagementPage';
import LoginPage from './pages/auth/LoginPage';
import AccountPage from './pages/auth/AccountPage';
import ProfilePage from './pages/profile/profilePage';
import CoordinatorLayout from './components/coordinator/CoordinatorLayout';
import StudentDirectoryPage from './pages/coordinator/StudentDirectoryPage';
import StudentAdvisorManagementPage from './pages/coordinator/StudentAdvisorManagementPage';
import StudentDetailPage from './pages/coordinator/StudentDetailPage';
import AdvisorManagementPage from './pages/coordinator/AdvisorManagementPage';
import './components/admin/admin.css';

export default function App() {
  return (
    <BrowserRouter>
      <div className="app-container">
        <Routes>
          <Route path="/" element={<Navigate to="/login" replace />} />
          <Route path="/login" element={<LoginPage />} />

          {/* Top-level profile redirect */}
          <Route path="/profile" element={<Navigate to="/admin/profile" replace />} />

          {/* Admin routes with nested Profile */}
          <Route path="/admin" element={<AdminLayout />}>
            <Route index element={<Navigate to="academic-terms" replace />} />
            <Route path="academic-terms" element={<AcademicTermsPage />} />
            <Route path="course-catalogue" element={<CourseCataloguePage />} />
            <Route path="profile" element={<ProfilePage />} />
          </Route>
            <Route path="course-catalogue" element={<CourseCataloguePage />} />
            <Route path="profile" element={<ProfilePage />} />
          </Route>

          <Route path="/coordinator" element={<CoordinatorLayout />}>
            <Route index element={<Navigate to="students" replace />} />
            <Route path="students" element={<StudentDirectoryPage />} />
            <Route path="students/:id" element={<StudentDetailPage />} />
            <Route path="advisors" element={<AdvisorManagementPage />} />
            <Route path="student-advisors" element={<StudentAdvisorManagementPage />} />
          </Route>
          <Route path="/account" element={<AccountPage />} />
          <Route path="*" element={<Navigate to="/login" replace />} />
        </Routes>
      </div>
    </BrowserRouter>
  );
}