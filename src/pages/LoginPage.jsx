import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Stethoscope,
  User,
  ArrowLeft,
  ArrowRight,
  Eye,
  EyeOff,
  ShieldCheck,
  Store,
  KeyRound,
  Sparkles,
  ListOrdered,
  Video,
  FileImage,
  UserPlus,
  LogIn,
} from 'lucide-react';
import Logo from '../components/Logo.jsx';
import { api } from '../lib/api.js';
import { getAuth, setAuth } from '../lib/auth.js';
import { disconnectSocket } from '../lib/socket.js';

const DEMO_ACCOUNTS = {
  doctor: [
    { username: 'dr.ananya', password: 'doctor123', label: 'Dr. Ananya Rao', sub: 'General Medicine • Rampur' },
    { username: 'dr.vikram', password: 'doctor123', label: 'Dr. Vikram Nair', sub: 'Family & Pediatrics • Sitapur' },
  ],
  patient: [
    { username: 'ramesh', password: 'patient123', label: 'Ramesh Kumar', sub: 'Rampur Village' },
    { username: 'lakshmi', password: 'patient123', label: 'Lakshmi Devi', sub: 'Sitapur Village' },
    { username: 'suresh', password: 'patient123', label: 'Suresh Reddy', sub: 'Kothapally' },
  ],
};

export default function LoginPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const embedded = searchParams.get('embedded') === '1';
  const slot = searchParams.get('slot') || '';
  const initialRoleParam = searchParams.get('role');
  const validInitialRole =
    initialRoleParam === 'doctor' || initialRoleParam === 'patient'
      ? initialRoleParam
      : null;

  const [selectedRole, setSelectedRole] = useState(validInitialRole);
  const [mode, setMode] = useState('login');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const [loginForm, setLoginForm] = useState({ username: '', password: '' });
  const [regForm, setRegForm] = useState({
    name: '',
    username: '',
    password: '',
    age: '',
    gender: 'Male',
    phone: '',
    village: 'Rampur Village',
    qualification: 'MBBS',
    specialty: 'General Medicine',
    clinic: 'MediPlus Rural PHC',
    bio: '',
    regNo: '',
  });

  function buildTargetPath(role) {
    const base = role === 'doctor' ? '/doctor' : '/patient';
    const qs = new URLSearchParams();
    if (embedded) qs.set('embedded', '1');
    if (slot) qs.set('slot', slot);
    const s = qs.toString();
    return s ? `${base}?${s}` : base;
  }

  useEffect(() => {
    const existing = getAuth(slot);
    if (existing?.token && existing?.user?.role) {
      navigate(buildTargetPath(existing.user.role), { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slot]);

  useEffect(() => {
    if (validInitialRole) {
      setSelectedRole(validInitialRole);
      setError('');
    }
  }, [validInitialRole]);

  async function handleLogin(e) {
    e.preventDefault();
    setError('');
    if (!loginForm.username.trim() || !loginForm.password) {
      setError('Please enter your username and password.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await api.login({
        role: selectedRole,
        username: loginForm.username.trim(),
        password: loginForm.password,
      });
      disconnectSocket();
      setAuth(res.token, res.user, slot);
      navigate(buildTargetPath(res.user.role), { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRegister(e) {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const payload =
        selectedRole === 'doctor'
          ? {
              role: 'doctor',
              name: regForm.name,
              username: regForm.username,
              password: regForm.password,
              qualification: regForm.qualification,
              specialty: regForm.specialty,
              clinic: regForm.clinic,
              village: regForm.village,
              bio: regForm.bio,
              regNo: regForm.regNo,
            }
          : {
              role: 'patient',
              name: regForm.name,
              username: regForm.username,
              password: regForm.password,
              age: regForm.age,
              gender: regForm.gender,
              phone: regForm.phone,
              village: regForm.village,
            };
      const res = await api.register(payload);
      disconnectSocket();
      setAuth(res.token, res.user, slot);
      navigate(buildTargetPath(res.user.role), { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  function fillDemo(acc) {
    setMode('login');
    setLoginForm({ username: acc.username, password: acc.password });
    setError('');
  }

  const isDoctor = selectedRole === 'doctor';

  return (
    <div className="min-h-screen flex flex-col bg-[#0f1224] text-white relative overflow-hidden">
      {/* Dashing ambient gradient orbs */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed -top-32 -left-24 h-[420px] w-[420px] rounded-full bg-indigo-600/30 blur-[120px]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed -bottom-32 -right-24 h-[420px] w-[420px] rounded-full bg-violet-600/25 blur-[120px]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed top-1/3 left-1/2 -translate-x-1/2 h-[300px] w-[520px] rounded-full bg-sky-500/10 blur-[100px]"
      />

      {!embedded && (
        <header className="relative z-10 border-b border-white/10 bg-[#0f1224]/70 backdrop-blur-md">
          <div className="mx-auto flex h-14 max-w-5xl items-center justify-between px-4 sm:px-5">
            <Logo light />
            <Link
              to="/pharmacy"
              className="inline-flex items-center gap-1.5 rounded-xl bg-white/8 px-3 py-1.5 text-xs font-semibold text-slate-200 ring-1 ring-white/12 transition hover:bg-amber-500/20 hover:text-amber-200 hover:ring-amber-400/30"
            >
              <Store className="h-3.5 w-3.5" />
              Medical Shop
            </Link>
          </div>
        </header>
      )}

      <main className="relative z-10 flex flex-1 items-center justify-center px-4 py-8 sm:px-6">
        <div className="w-full max-w-3xl">
          {!selectedRole ? (
            /* STEP 1: SLEEK ROLE SELECTOR */
            <div className="space-y-6 animate-slide-up">
              <div className="text-center">
                <div className="mx-auto inline-flex items-center gap-1.5 rounded-full bg-indigo-500/15 px-3 py-1 text-[11px] font-semibold text-indigo-200 ring-1 ring-indigo-400/25">
                  <Sparkles className="h-3 w-3 text-violet-300" />
                  Rural Telemedicine Platform
                </div>
                <h1 className="mt-4 font-display text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
                  Welcome to{' '}
                  <span className="bg-gradient-to-r from-indigo-300 via-violet-300 to-sky-300 bg-clip-text text-transparent">
                    MediPlus
                  </span>
                </h1>
                <p className="mx-auto mt-2 max-w-md text-xs leading-relaxed text-slate-300/90 sm:text-sm">
                  Select your role first, then sign in with your own credentials to enter your portal.
                </p>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                {/* Doctor Card */}
                <button
                  type="button"
                  onClick={() => {
                    setSelectedRole('doctor');
                    setMode('login');
                    setError('');
                  }}
                  className="group relative flex flex-col items-start rounded-2xl border border-white/12 bg-white/[0.06] p-6 text-left backdrop-blur-xl transition duration-200 hover:-translate-y-1 hover:border-indigo-400/60 hover:bg-white/[0.1] hover:shadow-2xl hover:shadow-indigo-900/40"
                >
                  <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 text-white shadow-lg shadow-indigo-600/30 transition group-hover:scale-105">
                    <Stethoscope className="h-6 w-6" />
                  </div>
                  <h2 className="mt-4 font-display text-xl font-bold text-white">
                    I am a Doctor
                  </h2>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-300/85">
                    Control your Online / Offline status, handle one FIFO patient at a time, start video calls, and send paper Rx photos.
                  </p>
                  <div className="mt-5 inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-500 to-violet-600 px-3.5 py-2 text-xs font-bold text-white shadow-md shadow-indigo-900/40 transition group-hover:from-indigo-400 group-hover:to-violet-500">
                    Doctor Login
                    <ArrowRight className="h-3.5 w-3.5 transition group-hover:translate-x-0.5" />
                  </div>
                </button>

                {/* Patient Card */}
                <button
                  type="button"
                  onClick={() => {
                    setSelectedRole('patient');
                    setMode('login');
                    setError('');
                  }}
                  className="group relative flex flex-col items-start rounded-2xl border border-white/12 bg-white/[0.06] p-6 text-left backdrop-blur-xl transition duration-200 hover:-translate-y-1 hover:border-sky-400/60 hover:bg-white/[0.1] hover:shadow-2xl hover:shadow-sky-900/30"
                >
                  <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-gradient-to-br from-sky-500 to-indigo-600 text-white shadow-lg shadow-sky-600/30 transition group-hover:scale-105">
                    <User className="h-6 w-6" />
                  </div>
                  <h2 className="mt-4 font-display text-xl font-bold text-white">
                    I am a Patient
                  </h2>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-300/85">
                    Send health requests, track your live FIFO turn, chat with your doctor, and share verified prescriptions at medical shops.
                  </p>
                  <div className="mt-5 inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-sky-500 to-indigo-600 px-3.5 py-2 text-xs font-bold text-white shadow-md shadow-sky-900/40 transition group-hover:from-sky-400 group-hover:to-indigo-500">
                    Patient Login
                    <ArrowRight className="h-3.5 w-3.5 transition group-hover:translate-x-0.5" />
                  </div>
                </button>
              </div>

              {!embedded && (
                <div className="flex flex-wrap items-center justify-center gap-5 pt-1 text-[11px] font-medium text-slate-400">
                  <span className="inline-flex items-center gap-1.5">
                    <ListOrdered className="h-3.5 w-3.5 text-indigo-400" />
                    FIFO Queue
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Video className="h-3.5 w-3.5 text-sky-400" />
                    Doctor-Only Video
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <FileImage className="h-3.5 w-3.5 text-violet-400" />
                    Paper Rx QR
                  </span>
                  <Link
                    to="/pharmacy"
                    className="inline-flex items-center gap-1.5 font-semibold text-amber-300 hover:underline"
                  >
                    <Store className="h-3.5 w-3.5" />
                    Verify Rx at Medical Shop
                  </Link>
                </div>
              )}
            </div>
          ) : (
            /* STEP 2: COMPACT CREDENTIALS CARD */
            <div className="mx-auto w-full max-w-sm rounded-2xl border border-white/15 bg-white p-5 text-slate-900 shadow-2xl shadow-black/40 animate-slide-up sm:p-6">
              <button
                type="button"
                onClick={() => {
                  setSelectedRole(null);
                  setError('');
                }}
                className="mb-3 inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 transition hover:text-indigo-700"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Change Role
              </button>

              <div className="flex items-center gap-3">
                <div
                  className={`flex h-10 w-10 items-center justify-center rounded-xl text-white shadow-md ${
                    isDoctor
                      ? 'bg-gradient-to-br from-indigo-600 to-violet-600 shadow-indigo-600/25'
                      : 'bg-gradient-to-br from-sky-500 to-indigo-600 shadow-sky-500/25'
                  }`}
                >
                  {isDoctor ? (
                    <Stethoscope className="h-5 w-5" />
                  ) : (
                    <User className="h-5 w-5" />
                  )}
                </div>
                <div>
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider ${
                      isDoctor
                        ? 'bg-indigo-50 text-indigo-700'
                        : 'bg-sky-50 text-sky-700'
                    }`}
                  >
                    <ShieldCheck className="h-2.5 w-2.5" />
                    {isDoctor ? 'Doctor Portal' : 'Patient Portal'}
                  </span>
                  <h1 className="font-display text-lg font-extrabold leading-tight text-slate-900">
                    {mode === 'login'
                      ? isDoctor
                        ? 'Doctor Sign In'
                        : 'Patient Sign In'
                      : isDoctor
                        ? 'New Doctor Account'
                        : 'New Patient Account'}
                  </h1>
                </div>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-0.5">
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setError('');
                  }}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-bold transition ${
                    mode === 'login'
                      ? 'bg-white text-indigo-700 shadow-xs'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  <LogIn className="h-3.5 w-3.5" />
                  Login
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('register');
                    setError('');
                  }}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-bold transition ${
                    mode === 'register'
                      ? 'bg-white text-indigo-700 shadow-xs'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  Register
                </button>
              </div>

              {mode === 'login' ? (
                <form onSubmit={handleLogin} className="mt-4 space-y-3">
                  <div>
                    <label className="mb-1 block text-[11px] font-bold text-slate-600">
                      Username
                    </label>
                    <input
                      type="text"
                      required
                      autoComplete="username"
                      value={loginForm.username}
                      onChange={(e) =>
                        setLoginForm((f) => ({ ...f, username: e.target.value }))
                      }
                      placeholder={isDoctor ? 'dr.ananya' : 'ramesh'}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm outline-none transition focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-500/15"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-[11px] font-bold text-slate-600">
                      Password
                    </label>
                    <div className="relative">
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        autoComplete="current-password"
                        value={loginForm.password}
                        onChange={(e) =>
                          setLoginForm((f) => ({ ...f, password: e.target.value }))
                        }
                        placeholder="Enter password"
                        className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-3 pr-9 text-sm outline-none transition focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-500/15"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        className="absolute right-2.5 top-2.5 text-slate-400 hover:text-indigo-700"
                        tabIndex={-1}
                      >
                        {showPassword ? (
                          <EyeOff className="h-4 w-4" />
                        ) : (
                          <Eye className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  {error && (
                    <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
                      {error}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={submitting}
                    className={`inline-flex w-full items-center justify-center gap-2 rounded-xl py-2.5 text-sm font-bold text-white shadow-md transition disabled:opacity-60 ${
                      isDoctor
                        ? 'bg-gradient-to-r from-indigo-600 to-violet-600 shadow-indigo-600/25 hover:from-indigo-500 hover:to-violet-500'
                        : 'bg-gradient-to-r from-sky-500 to-indigo-600 shadow-sky-500/25 hover:from-sky-400 hover:to-indigo-500'
                    }`}
                  >
                    <KeyRound className="h-4 w-4" />
                    {submitting ? 'Signing in...' : 'Sign In'}
                  </button>

                  {/* Compact demo accounts */}
                  <div className="rounded-xl border border-slate-200/80 bg-slate-50/80 p-2.5">
                    <div className="mb-1.5 text-[9px] font-bold uppercase tracking-wider text-slate-400">
                      Quick-fill Demo Accounts
                    </div>
                    <div className="space-y-1">
                      {DEMO_ACCOUNTS[selectedRole].map((acc) => (
                        <button
                          key={acc.username}
                          type="button"
                          onClick={() => fillDemo(acc)}
                          className="flex w-full items-center justify-between rounded-lg border border-transparent bg-white px-2.5 py-1.5 text-left text-[11px] shadow-2xs transition hover:border-indigo-200 hover:bg-indigo-50/60"
                        >
                          <span className="font-semibold text-slate-800">{acc.label}</span>
                          <span className="font-mono text-[10px] font-semibold text-indigo-600">
                            {acc.username} / {acc.password}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                </form>
              ) : (
                <form onSubmit={handleRegister} className="mt-4 space-y-2.5">
                  <div>
                    <label className="mb-1 block text-[11px] font-bold text-slate-600">
                      Full Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={regForm.name}
                      onChange={(e) => setRegForm((f) => ({ ...f, name: e.target.value }))}
                      placeholder={isDoctor ? 'Dr. Meera Sharma' : 'Sita Devi'}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm outline-none focus:border-indigo-500 focus:bg-white"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="mb-1 block text-[11px] font-bold text-slate-600">
                        Username *
                      </label>
                      <input
                        type="text"
                        required
                        value={regForm.username}
                        onChange={(e) =>
                          setRegForm((f) => ({ ...f, username: e.target.value }))
                        }
                        placeholder={isDoctor ? 'dr.meera' : 'sita.devi'}
                        className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm outline-none focus:border-indigo-500 focus:bg-white"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-bold text-slate-600">
                        Password *
                      </label>
                      <input
                        type="password"
                        required
                        minLength={6}
                        value={regForm.password}
                        onChange={(e) =>
                          setRegForm((f) => ({ ...f, password: e.target.value }))
                        }
                        placeholder="Min 6 chars"
                        className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm outline-none focus:border-indigo-500 focus:bg-white"
                      />
                    </div>
                  </div>

                  {isDoctor ? (
                    <div className="space-y-2.5">
                      <div className="grid grid-cols-2 gap-2.5">
                        <div>
                          <label className="mb-1 block text-[11px] font-bold text-slate-600">
                            Specialty
                          </label>
                          <input
                            type="text"
                            value={regForm.specialty}
                            onChange={(e) =>
                              setRegForm((f) => ({ ...f, specialty: e.target.value }))
                            }
                            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs outline-none focus:border-indigo-500 focus:bg-white"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-[11px] font-bold text-slate-600">
                            Village / Area *
                          </label>
                          <input
                            type="text"
                            required
                            value={regForm.village}
                            onChange={(e) =>
                              setRegForm((f) => ({ ...f, village: e.target.value }))
                            }
                            placeholder="Rampur Village"
                            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs outline-none focus:border-indigo-500 focus:bg-white"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] font-bold text-slate-600">
                          Hospital / Clinic *
                        </label>
                        <input
                          type="text"
                          required
                          value={regForm.clinic}
                          onChange={(e) =>
                            setRegForm((f) => ({ ...f, clinic: e.target.value }))
                          }
                          placeholder="e.g., MediPlus Rural PHC, Rampur"
                          className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs outline-none focus:border-indigo-500 focus:bg-white"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] font-bold text-slate-600">
                          Short Bio (optional)
                        </label>
                        <textarea
                          rows={2}
                          value={regForm.bio}
                          onChange={(e) =>
                            setRegForm((f) => ({ ...f, bio: e.target.value }))
                          }
                          placeholder="e.g., General physician working at MediPlus PHC, treating fevers & everyday care."
                          className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs outline-none focus:border-indigo-500 focus:bg-white"
                        />
                      </div>
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="mb-1 block text-[11px] font-bold text-slate-600">
                          Village
                        </label>
                        <input
                          type="text"
                          value={regForm.village}
                          onChange={(e) =>
                            setRegForm((f) => ({ ...f, village: e.target.value }))
                          }
                          className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs outline-none focus:border-indigo-500 focus:bg-white"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] font-bold text-slate-600">
                          Age
                        </label>
                        <input
                          type="number"
                          min="0"
                          max="120"
                          value={regForm.age}
                          onChange={(e) =>
                            setRegForm((f) => ({ ...f, age: e.target.value }))
                          }
                          placeholder="28"
                          className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs outline-none focus:border-indigo-500 focus:bg-white"
                        />
                      </div>
                    </div>
                  )}

                  {error && (
                    <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
                      {error}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={submitting}
                    className={`inline-flex w-full items-center justify-center gap-2 rounded-xl py-2.5 text-sm font-bold text-white shadow-md transition disabled:opacity-60 ${
                      isDoctor
                        ? 'bg-gradient-to-r from-indigo-600 to-violet-600 shadow-indigo-600/25 hover:from-indigo-500 hover:to-violet-500'
                        : 'bg-gradient-to-r from-sky-500 to-indigo-600 shadow-sky-500/25 hover:from-sky-400 hover:to-indigo-500'
                    }`}
                  >
                    <UserPlus className="h-4 w-4" />
                    {submitting ? 'Creating...' : 'Create Account'}
                  </button>
                </form>
              )}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
