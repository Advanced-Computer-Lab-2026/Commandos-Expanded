import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import AdminLayout from './components/admin/AdminLayout';
import AcademicTermsPage from './pages/admin/AcademicTermsPage';
import CourseCataloguePage from './pages/admin/CourseCataloguePage';
import LoginPage from './pages/auth/LoginPage';
import StudentDetailPage from './pages/coordinator/StudentDetailPage';
import AdvisorManagementPage from './pages/coordinator/AdvisorManagementPage';
import ProfilePage from './pages/profile/profilePage';
import './components/admin/admin.css';

export default function App() {
  return (
    <BrowserRouter>
      <div className="app-container">
        <Routes>
          {/* Default redirect to login */}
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

          {/* Coordinator routes */}
          <Route path="/coordinator/students/:id" element={<StudentDetailPage />} />
          <Route path="/coordinator/advisors" element={<AdvisorManagementPage />} />

          {/* Fallback */}
          <Route path="*" element={<Navigate to="/login" replace />} />
        </Routes>
      </div>
    </BrowserRouter>
  );
}