import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import AdminLayout from './components/admin/AdminLayout';
import AcademicTermsPage from './pages/admin/AcademicTermsPage';
import CourseCataloguePage from './pages/admin/CourseCataloguePage';
import LoginPage from './pages/auth/LoginPage';
import './components/admin/admin.css';
import StudentDetailPage from './pages/coordinator/StudentDetailPage';
import AdvisorManagementPage from './pages/coordinator/AdvisorManagementPage';
import CoordinatorLayout from './components/coordinator/CoordinatorLayout';
import StudentDirectoryPage from './pages/coordinator/StudentDirectoryPage';
import AccountPage from './pages/auth/AccountPage';
import StudentAdvisorManagementPage from './pages/coordinator/StudentAdvisorManagementPage';
import ScheduleTemplatesPage from './pages/coordinator/ScheduleTemplatesPage';

export default function App() {
  return (
    <BrowserRouter>
      <div className="app-container">
        <Routes>
          <Route path="/" element={<Navigate to="/account" replace />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/admin" element={<AdminLayout />}>
            <Route index element={<Navigate to="academic-terms" replace />} />
            <Route path="academic-terms" element={<AcademicTermsPage />} />
            <Route path="course-catalogue" element={<CourseCataloguePage />} />
          </Route>
          <Route path="/coordinator" element={<CoordinatorLayout />}>
            <Route index element={<Navigate to="students" replace />} />
            <Route path="students" element={<StudentDirectoryPage />} />
            <Route path="students/:id" element={<StudentDetailPage />} />
            <Route path="advisors" element={<AdvisorManagementPage />} />
            <Route path="student-advisors" element={<StudentAdvisorManagementPage />} />
            <Route path="schedule-templates" element={<ScheduleTemplatesPage />} />
          </Route>
          <Route path="/account" element={<AccountPage />} />
          <Route path="*" element={<Navigate to="/account" replace />} />
        </Routes>
      </div>
    </BrowserRouter>
  );
}
