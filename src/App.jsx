import React from 'react';
import { Routes, Route, Navigate, useSearchParams } from 'react-router-dom';
import LoginPage from './pages/LoginPage.jsx';
import PatientPortal from './pages/PatientPortal.jsx';
import DoctorPortal from './pages/DoctorPortal.jsx';
import PharmacyPortal from './pages/PharmacyPortal.jsx';
import { getAuth } from './lib/auth.js';

function RequireRole({ role, children }) {
  const [searchParams] = useSearchParams();
  const slot = searchParams.get('slot') || '';
  const embedded = searchParams.get('embedded') === '1';
  const auth = getAuth(slot);

  if (!auth?.token || !auth?.user) {
    const qs = new URLSearchParams({ role });
    if (embedded) qs.set('embedded', '1');
    if (slot) qs.set('slot', slot);
    return <Navigate to={`/?${qs.toString()}`} replace />;
  }

  if (auth.user.role !== role) {
    const target = auth.user.role === 'doctor' ? '/doctor' : '/patient';
    const qs = new URLSearchParams();
    if (embedded) qs.set('embedded', '1');
    if (slot) qs.set('slot', slot);
    const s = qs.toString();
    return <Navigate to={s ? `${target}?${s}` : target} replace />;
  }

  return children;
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<LoginPage />} />
      <Route path="/login" element={<LoginPage />} />
      <Route
        path="/patient"
        element={
          <RequireRole role="patient">
            <PatientPortal />
          </RequireRole>
        }
      />
      <Route
        path="/doctor"
        element={
          <RequireRole role="doctor">
            <DoctorPortal />
          </RequireRole>
        }
      />
      <Route path="/pharmacy" element={<PharmacyPortal />} />
      <Route path="/pharmacy/:code" element={<PharmacyPortal />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
