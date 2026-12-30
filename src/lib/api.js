import { getToken } from './auth.js';

export const API_BASE = (import.meta.env.VITE_API_URL || '').trim().replace(/\/+$/, '');

export function resolveAssetUrl(pathOrUrl) {
  if (!pathOrUrl) return '';
  if (/^(https?:|data:|blob:)/i.test(pathOrUrl)) return pathOrUrl;
  return `${API_BASE}${pathOrUrl.startsWith('/') ? '' : '/'}${pathOrUrl}`;
}

async function request(url, options = {}) {
  const token = getToken();
  const headers = {
    ...(options.headers || {}),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const fullUrl = url.startsWith('http') ? url : `${API_BASE}${url}`;
  const res = await fetch(fullUrl, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
}

export const api = {
  // Public directory & auth
  listDoctors: () => request('/api/doctors'),
  login: (payload) =>
    request('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),
  register: (payload) =>
    request('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),
  me: () => request('/api/auth/me'),
  logout: () => request('/api/auth/logout', { method: 'POST' }),

  // Doctor endpoints
  getDoctorState: () => request('/api/doctor/state'),
  setDoctorStatus: (status) =>
    request('/api/doctor/status', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    }),
  updateDoctorProfile: (payload) =>
    request('/api/doctor/profile', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),
  acceptRequest: (id) =>
    request(`/api/doctor/requests/${id}/accept`, { method: 'POST' }),
  declineRequest: (id, reason = '') =>
    request(`/api/doctor/requests/${id}/decline`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason }),
    }),
  endConsultation: (id, summary = '') =>
    request(`/api/doctor/requests/${id}/end`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ summary }),
    }),
  uploadPrescriptionFile: (id, formData) =>
    request(`/api/doctor/requests/${id}/prescription`, {
      method: 'POST',
      body: formData,
    }),
  uploadPrescriptionDataUrl: (id, payload) =>
    request(`/api/doctor/requests/${id}/prescription`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  // Patient endpoints
  getPatientState: () => request('/api/patient/state'),
  createPatientRequest: (payload) =>
    request('/api/patient/requests', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),
  cancelPatientRequest: (id) =>
    request(`/api/patient/requests/${id}/cancel`, {
      method: 'POST',
    }),
  getMessages: (id) => request(`/api/consultations/${id}/messages`),

  // Pharmacy endpoints
  listPrescriptions: () => request('/api/prescriptions'),
  getPrescription: (code) =>
    request(`/api/prescriptions/${encodeURIComponent(code)}`),
  getPrescriptionQr: (code) =>
    request(
      `/api/prescriptions/${encodeURIComponent(code)}/qr?origin=${encodeURIComponent(
        window.location.origin
      )}`
    ),
  dispensePrescription: (code, pharmacyName) =>
    request(`/api/prescriptions/${encodeURIComponent(code)}/dispense`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pharmacyName }),
    }),
};

export function formatTime(iso) {
  if (!iso) return '';
  return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function formatDateTime(iso) {
  if (!iso) return '';
  return new Date(iso).toLocaleString([], {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}
