import { BrowserRouter, Routes, Route, Navigate, Link } from 'react-router-dom';
import AdminLayout from './components/admin/AdminLayout';
import AcademicTermsPage from './pages/admin/AcademicTermsPage';
import CourseCataloguePage from './pages/admin/CourseCataloguePage';
import LoginPage from './pages/auth/LoginPage';
import './components/admin/admin.css';

export default function App() {
  return (
    <BrowserRouter>
      <div className="app-container">
        <Routes>
          <Route path="/" element={<div><h1 style={{ textAlign: 'center', marginTop: '50px' }}>Commandos-Expanded Advising System</h1><Link to="/admin/academic-terms">Open academic administration</Link></div>} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/admin" element={<AdminLayout />}>
            <Route index element={<Navigate to="academic-terms" replace />} />
            <Route path="academic-terms" element={<AcademicTermsPage />} />
            <Route path="course-catalogue" element={<CourseCataloguePage />} />
          </Route>
        </Routes>
      </div>
    </BrowserRouter>
  );
}
