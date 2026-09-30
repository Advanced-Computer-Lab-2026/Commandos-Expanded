import React from 'react';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import StudentDetailPage from './pages/coordinator/StudentDetailPage';
import AdvisorManagementPage from './pages/coordinator/AdvisorManagementPage';

export default function App() {
  return (
    <BrowserRouter>
      <div className="app-container">
        <Routes>
          <Route path="/" element={<h1 style={{ textAlign: 'center', marginTop: '50px' }}>Commandos-Expanded Advising System</h1>} />
          <Route path="/login" element={<div>Login Page Stub</div>} />
          <Route path="/coordinator/students/:id" element={<StudentDetailPage />} />
          <Route path="/coordinator/advisors" element={<AdvisorManagementPage />} />
        </Routes>
      </div>
    </BrowserRouter>
  );
}