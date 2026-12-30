import React from 'react';
import { Plus } from 'lucide-react';

export default function Logo({ compact = false, light = false }) {
  return (
    <div className="inline-flex items-center gap-2 select-none">
      <div
        className={`flex h-8 w-8 items-center justify-center rounded-xl shadow-sm ${
          light
            ? 'bg-white text-indigo-700 shadow-indigo-950/20'
            : 'bg-gradient-to-br from-indigo-600 via-indigo-600 to-violet-600 text-white shadow-indigo-600/25'
        }`}
      >
        <Plus className="h-4.5 w-4.5" strokeWidth={3} />
      </div>
      {!compact && (
        <div className="leading-none">
          <div
            className={`font-display text-base font-extrabold tracking-tight ${
              light ? 'text-white' : 'text-slate-900'
            }`}
          >
            Medi<span className={light ? 'text-violet-200' : 'text-indigo-600'}>Plus</span>
          </div>
          <div
            className={`mt-0.5 text-[9px] font-semibold uppercase tracking-[0.18em] ${
              light ? 'text-indigo-200/90' : 'text-slate-400'
            }`}
          >
            Rural Care
          </div>
        </div>
      )}
    </div>
  );
}
