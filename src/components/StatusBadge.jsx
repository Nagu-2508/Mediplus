import React from 'react';

export function DoctorStatusPill({ status, isBusy = false }) {
  const online = status === 'online';
  if (!online) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-300/80 bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">
        <span className="h-1.5 w-1.5 rounded-full bg-slate-400" />
        Offline
      </span>
    );
  }
  if (isBusy) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
        <span className="h-1.5 w-1.5 rounded-full bg-amber-500 animate-pulse" />
        In Consultation
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-200 bg-sky-50 px-2.5 py-0.5 text-[11px] font-semibold text-sky-700">
      <span className="h-1.5 w-1.5 rounded-full bg-sky-500 animate-pulse" />
      Online
    </span>
  );
}

export function RequestStatusPill({ status }) {
  const map = {
    queued: {
      label: 'In FIFO Queue',
      cls: 'bg-amber-50 text-amber-800 border-amber-200',
    },
    notified: {
      label: 'Notifying Doctor',
      cls: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    },
    active: {
      label: 'Live Chat',
      cls: 'bg-sky-50 text-sky-700 border-sky-200',
    },
    completed: {
      label: 'Completed',
      cls: 'bg-violet-50 text-violet-700 border-violet-200',
    },
    declined: {
      label: 'Declined',
      cls: 'bg-rose-50 text-rose-700 border-rose-200',
    },
    cancelled: {
      label: 'Cancelled',
      cls: 'bg-slate-100 text-slate-600 border-slate-200',
    },
  };
  const cfg = map[status] || map.queued;
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${cfg.cls}`}
    >
      {cfg.label}
    </span>
  );
}
