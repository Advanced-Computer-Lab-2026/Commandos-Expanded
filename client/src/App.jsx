import { BrowserRouter, Routes, Route, Navigate, Link } from 'react-router-dom';
import AdminLayout from './components/admin/AdminLayout';
import AcademicTermsPage from './pages/admin/AcademicTermsPage';
import CourseCataloguePage from './pages/admin/CourseCataloguePage';
import LoginPage from './pages/auth/LoginPage';
import StudentHomePage from './pages/student/StudentHomePage';
import './components/admin/admin.css';
import StudentDetailPage from './pages/coordinator/StudentDetailPage';
import AdvisorManagementPage from './pages/coordinator/AdvisorManagementPage';
import StudentDirectoryPage from './pages/coordinator/StudentDirectoryPage';

export default function App() {
  return (
    <BrowserRouter>
      <div className="app-container">
        <Routes>
          <Route path="/" element={<div><h1 style={{ textAlign: 'center', marginTop: '50px' }}>Commandos-Expanded Advising System</h1><Link to="/admin/academic-terms">Open academic administration</Link></div>} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/student/home" element={<StudentHomePage />} />

          {/* Admin Routes */}
          <Route path="/admin" element={<AdminLayout allowedRoles={['Administrator']} />}>
            <Route index element={<Navigate to="academic-terms" replace />} />
            <Route path="academic-terms" element={<AcademicTermsPage />} />
            <Route path="course-catalogue" element={<CourseCataloguePage />} />
            <Route path="students" element={<StudentDirectoryPage />} />
            <Route path="students/:id" element={<StudentDetailPage />} />
          </Route>

          {/* Coordinator Routes - Wrapped in AdminLayout to ensure sidebar/topbar render */}
          <Route path="/coordinator" element={<AdminLayout allowedRoles={['Coordinator', 'Administrator']} />}>
            <Route path="students" element={<StudentDirectoryPage />} />
            <Route path="students/:id" element={<StudentDetailPage />} />
            <Route path="advisors" element={<AdvisorManagementPage />} />
            <Route path="dashboard" element={<div>Coordinator Dashboard (Stub)</div>} />
            <Route path="templates" element={<div>Templates (Stub)</div>} />
          </Route>

        </Routes>
      </div>
    </BrowserRouter>
  );
}
