import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import AdminLayout from './components/admin/AdminLayout';
import AcademicTermsPage from './pages/admin/AcademicTermsPage';
import CourseCataloguePage from './pages/admin/CourseCataloguePage';
import LoginPage from './pages/auth/LoginPage';
import './components/admin/admin.css';
import StudentDetailPage from './pages/coordinator/StudentDetailPage';
import AdvisorManagementPage from './pages/coordinator/AdvisorManagementPage';
import AuthProvider from './context/AuthContext';
import { useAuth, homeForRole } from './context/authSession';
import ProtectedRoute from './components/auth/ProtectedRoute';
import SessionLayout from './components/auth/SessionLayout';
import SessionStatus from './components/auth/SessionStatus';
import AccountHomePage from './pages/auth/AccountHomePage';
import './components/auth/auth.css';

function HomeRedirect() {
  const { status, user } = useAuth();
  if (status === 'loading' || status === 'error') return <SessionStatus />;
  return <Navigate to={homeForRole(user?.role)} replace />;
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <div className="app-container">
          <Routes>
            <Route path="/" element={<HomeRedirect />} />
            <Route path="/login" element={<LoginPage />} />
            <Route element={<ProtectedRoute roles={['Administrator']} />}>
              <Route path="/admin" element={<AdminLayout />}>
                <Route index element={<Navigate to="academic-terms" replace />} />
                <Route path="academic-terms" element={<AcademicTermsPage />} />
                <Route path="course-catalogue" element={<CourseCataloguePage />} />
              </Route>
            </Route>
            <Route element={<ProtectedRoute />}>
              <Route element={<SessionLayout />}>
                <Route element={<ProtectedRoute roles={['Coordinator']} />}>
                  <Route path="/coordinator" element={<Navigate to="/coordinator/advisors" replace />} />
                  <Route path="/coordinator/advisors" element={<AdvisorManagementPage />} />
                </Route>
                <Route element={<ProtectedRoute roles={['Coordinator', 'Administrator']} />}>
                  <Route path="/coordinator/students/:id" element={<StudentDetailPage />} />
                </Route>
                <Route element={<ProtectedRoute roles={['Advisor']} />}>
                  <Route path="/advisor" element={<AccountHomePage />} />
                </Route>
                <Route element={<ProtectedRoute roles={['Normal Student', 'Advising Student']} />}>
                  <Route path="/student" element={<AccountHomePage />} />
                </Route>
              </Route>
            </Route>
            <Route path="*" element={<HomeRedirect />} />
          </Routes>
        </div>
      </AuthProvider>
    </BrowserRouter>
  );
}
