import React from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Stethoscope, User, Store, LogOut } from 'lucide-react';
import Logo from './Logo.jsx';
import { clearAuth, getAuth } from '../lib/auth.js';
import { api } from '../lib/api.js';
import { disconnectSocket } from '../lib/socket.js';

export default function Navbar({ rightSlot = null, embedded = false }) {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const auth = getAuth();

  if (embedded) return null;

  async function handleLogout() {
    try {
      await api.logout();
    } catch {
      // ignore network error during logout
    }
    disconnectSocket();
    clearAuth();
    navigate('/', { replace: true });
  }

  const navLinks = [
    auth?.user?.role === 'doctor'
      ? { to: '/doctor', label: 'Console', icon: Stethoscope }
      : auth?.user?.role === 'patient'
        ? { to: '/patient', label: 'My Visits', icon: User }
        : { to: '/', label: 'Login', icon: User },
    { to: '/pharmacy', label: 'Medical Shop', icon: Store },
  ];

  return (
    <header className="sticky top-0 z-30 border-b border-indigo-950/10 bg-[#14172b] text-white shadow-sm">
      <div className="mx-auto flex h-14 max-w-5xl items-center justify-between gap-3 px-4 sm:px-5">
        <Link
          to={
            auth?.user?.role === 'doctor'
              ? '/doctor'
              : auth?.user?.role === 'patient'
                ? '/patient'
                : '/'
          }
          className="shrink-0"
        >
          <Logo light />
        </Link>

        <nav className="hidden items-center gap-1 rounded-xl bg-white/8 p-0.5 ring-1 ring-white/10 md:flex">
          {navLinks.map(({ to, label, icon: Icon }) => {
            const active = pathname === to || (to !== '/' && pathname.startsWith(`${to}/`));
            return (
              <Link
                key={to}
                to={to}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-semibold transition ${
                  active
                    ? 'bg-gradient-to-r from-indigo-500 to-violet-500 text-white shadow-sm'
                    : 'text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {label}
              </Link>
            );
          })}
        </nav>

        <div className="flex items-center gap-2">
          {rightSlot}
          {auth?.user && (
            <div className="flex items-center gap-2">
              <div className="hidden items-center gap-1.5 rounded-lg bg-white/8 px-2.5 py-1 text-[11px] ring-1 ring-white/10 sm:flex">
                <span className="font-semibold text-white">{auth.user.name}</span>
                <span className="rounded bg-indigo-500/30 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-indigo-200">
                  {auth.user.role}
                </span>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                title="Logout"
                className="inline-flex items-center gap-1 rounded-lg bg-rose-500/15 px-2.5 py-1.5 text-[11px] font-semibold text-rose-200 ring-1 ring-rose-400/25 transition hover:bg-rose-500/30 hover:text-white"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Logout</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
