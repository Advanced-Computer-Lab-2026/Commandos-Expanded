import React from 'react';
import { BrowserRouter, Routes, Route } from 'react-router-dom';

export default function App() {
  return (
    <BrowserRouter>
      <div className="app-container">
        <Routes>
          <Route path="/" element={<h1 style={{ textAlign: 'center', marginTop: '50px' }}>Commandos-Expanded Advising System</h1>} />
          <Route path="/login" element={<div>Login Page Stub</div>} />
        </Routes>
      </div>
    </BrowserRouter>
  );
}