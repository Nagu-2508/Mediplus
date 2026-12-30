import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  Store,
  Search,
  CheckCircle2,
  ShieldCheck,
  ZoomIn,
  X,
  ArrowLeft,
  FileText,
  Download,
  User,
  Stethoscope,
} from 'lucide-react';
import Navbar from '../components/Navbar.jsx';
import { api, formatDateTime, resolveAssetUrl } from '../lib/api.js';
import { getSocket } from '../lib/socket.js';

export default function PharmacyPortal() {
  const { code } = useParams();
  const navigate = useNavigate();

  const [lookupCode, setLookupCode] = useState(code || '');
  const [prescription, setPrescription] = useState(null);
  const [recentList, setRecentList] = useState([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [pharmacyName, setPharmacyName] = useState(
    () => localStorage.getItem('mediplus_pharmacy_name') || 'Sri Sai Medical Hall'
  );
  const [dispensing, setDispensing] = useState(false);
  const [zoomOpen, setZoomOpen] = useState(false);

  useEffect(() => {
    api
      .listPrescriptions()
      .then((res) => setRecentList(res.prescriptions || []))
      .catch(() => {});

    const socket = getSocket();
    const onUpdated = (rx) => {
      setRecentList((prev) => {
        const exists = prev.some((p) => p.code === rx.code);
        return exists ? prev.map((p) => (p.code === rx.code ? rx : p)) : [rx, ...prev];
      });
      setPrescription((cur) => (cur?.code === rx.code ? rx : cur));
    };
    socket.on('pharmacy:updated', onUpdated);
    socket.on('prescription:sent', onUpdated);
    return () => {
      socket.off('pharmacy:updated', onUpdated);
      socket.off('prescription:sent', onUpdated);
    };
  }, []);

  useEffect(() => {
    if (!code) {
      setPrescription(null);
      setError('');
      return;
    }
    setLookupCode(code);
    setLoading(true);
    setError('');
    api
      .getPrescription(code)
      .then((res) => setPrescription(res.prescription))
      .catch((err) => {
        setPrescription(null);
        setError(err.message);
      })
      .finally(() => setLoading(false));
  }, [code]);

  function handleSearch(e) {
    e.preventDefault();
    if (!lookupCode.trim()) return;
    navigate(`/pharmacy/${encodeURIComponent(lookupCode.trim().toUpperCase())}`);
  }

  async function handleDispense() {
    if (!prescription || dispensing) return;
    setDispensing(true);
    try {
      localStorage.setItem('mediplus_pharmacy_name', pharmacyName.trim() || 'Local Medical Shop');
      const res = await api.dispensePrescription(prescription.code, pharmacyName);
      setPrescription(res.prescription);
    } catch (err) {
      setError(err.message);
    } finally {
      setDispensing(false);
    }
  }

  return (
    <div className="min-h-screen">
      <Navbar />

      <main className="mx-auto max-w-4xl px-4 py-6 sm:px-5">
        <div className="mb-5 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm shadow-indigo-950/[0.04]">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-amber-500 to-orange-500 text-white shadow-sm">
                <Store className="h-5 w-5" />
              </div>
              <div>
                <h1 className="font-display text-lg font-extrabold text-slate-900">
                  Medical Shop Verification
                </h1>
                <p className="text-xs text-slate-500">
                  Enter an Rx code or scan the patient’s QR to inspect the doctor’s paper photo.
                </p>
              </div>
            </div>
            {code && (
              <Link
                to="/pharmacy"
                className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                All Rx
              </Link>
            )}
          </div>

          <form onSubmit={handleSearch} className="mt-4 flex flex-wrap gap-2">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={lookupCode}
                onChange={(e) => setLookupCode(e.target.value)}
                placeholder="MP-1001-AB12"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 font-mono text-sm uppercase outline-none focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-500/15"
              />
            </div>
            <button
              type="submit"
              className="rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-5 py-2 text-xs font-bold text-white shadow-sm hover:from-indigo-500 hover:to-violet-500"
            >
              Verify Code
            </button>
          </form>
        </div>

        {loading && (
          <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-xs text-slate-500">
            Loading prescription...
          </div>
        )}

        {error && (
          <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-center text-xs font-semibold text-rose-700">
            {error}
          </div>
        )}

        {prescription ? (
          <div className="grid gap-4 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <div className="overflow-hidden rounded-2xl border border-indigo-200/80 bg-white shadow-sm">
                <div className="flex items-center justify-between border-b border-indigo-100 bg-indigo-50 px-4 py-2.5">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-indigo-800">
                    <ShieldCheck className="h-4 w-4" />
                    Verified Paper Prescription
                  </span>
                  <button
                    type="button"
                    onClick={() => setZoomOpen(true)}
                    className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-[11px] font-semibold text-indigo-700 ring-1 ring-indigo-200"
                  >
                    <ZoomIn className="h-3 w-3" />
                    Zoom
                  </button>
                </div>
                <img
                  src={resolveAssetUrl(prescription.imageUrl)}
                  alt={prescription.code}
                  onClick={() => setZoomOpen(true)}
                  className="max-h-[460px] w-full cursor-zoom-in bg-slate-100 object-contain"
                />
                <div className="flex items-center justify-between border-t border-slate-200 px-4 py-2.5 text-xs">
                  <span className="font-mono font-bold text-slate-900">{prescription.code}</span>
                  <a
                    href={resolveAssetUrl(prescription.imageUrl)}
                    download={`MediPlus-${prescription.code}.jpg`}
                    className="inline-flex items-center gap-1 font-semibold text-indigo-600 hover:underline"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Download
                  </a>
                </div>
              </div>
            </div>

            <div className="space-y-3 lg:col-span-5">
              <div className="space-y-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Status
                  </span>
                  {prescription.dispensed ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-sky-100 px-2.5 py-0.5 text-[11px] font-bold text-sky-800">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Dispensed
                    </span>
                  ) : (
                    <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-800">
                      Pending
                    </span>
                  )}
                </div>

                <div className="space-y-1.5 rounded-xl bg-slate-50 p-3 text-xs">
                  <div className="flex items-center gap-1.5 font-bold text-slate-900">
                    <User className="h-3.5 w-3.5 text-indigo-600" />
                    {prescription.patientName}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {prescription.patientVillage} • {prescription.symptomCategory}
                  </div>
                </div>

                <div className="space-y-1 rounded-xl bg-slate-50 p-3 text-xs">
                  <div className="flex items-center gap-1.5 font-bold text-slate-900">
                    <Stethoscope className="h-3.5 w-3.5 text-indigo-600" />
                    {prescription.doctorName}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Reg: {prescription.doctorRegNo} • {formatDateTime(prescription.issuedAt)}
                  </div>
                </div>

                {prescription.notes && (
                  <div className="rounded-xl bg-indigo-50/70 p-3 text-xs text-indigo-900">
                    <div className="font-bold">Notes</div>
                    <p className="mt-0.5">{prescription.notes}</p>
                  </div>
                )}

                {prescription.dispensed ? (
                  <div className="rounded-xl border border-sky-200 bg-sky-50 p-3 text-xs text-sky-900">
                    <div className="font-bold">Dispensed by {prescription.dispensedBy}</div>
                    <div className="text-[11px] text-sky-700">
                      {formatDateTime(prescription.dispensedAt)}
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <input
                      type="text"
                      value={pharmacyName}
                      onChange={(e) => setPharmacyName(e.target.value)}
                      placeholder="Medical Shop Name"
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none focus:border-indigo-500"
                    />
                    <button
                      type="button"
                      onClick={handleDispense}
                      disabled={dispensing}
                      className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 py-2.5 text-xs font-bold text-white shadow-sm hover:from-indigo-500 hover:to-violet-500 disabled:opacity-60"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      {dispensing ? 'Updating...' : 'Mark Medicines Dispensed'}
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        ) : !code ? (
          <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
            <h2 className="font-display text-sm font-bold text-slate-900">
              Recent Prescriptions
            </h2>
            {recentList.length === 0 ? (
              <div className="py-10 text-center">
                <FileText className="mx-auto h-8 w-8 text-slate-300" />
                <p className="mt-2 text-xs font-semibold text-slate-600">
                  No prescriptions uploaded yet
                </p>
              </div>
            ) : (
              <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {recentList.map((rx) => (
                  <Link
                    key={rx.id}
                    to={`/pharmacy/${rx.code}`}
                    className="group overflow-hidden rounded-xl border border-slate-200 bg-white transition hover:border-indigo-300 hover:shadow-md"
                  >
                    <img
                      src={resolveAssetUrl(rx.imageUrl)}
                      alt={rx.code}
                      className="h-32 w-full bg-slate-100 object-cover transition group-hover:scale-[1.03]"
                    />
                    <div className="p-3">
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-[11px] font-bold text-indigo-700">
                          {rx.code}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[9px] font-bold uppercase ${
                            rx.dispensed
                              ? 'bg-sky-100 text-sky-800'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {rx.dispensed ? 'Done' : 'Ready'}
                        </span>
                      </div>
                      <div className="mt-1 text-xs font-bold text-slate-900">{rx.patientName}</div>
                      <div className="text-[10px] text-slate-500">{rx.symptomCategory}</div>
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </div>
        ) : null}
      </main>

      {zoomOpen && prescription && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/90 p-4"
          onClick={() => setZoomOpen(false)}
        >
          <button
            type="button"
            onClick={() => setZoomOpen(false)}
            className="absolute right-4 top-4 rounded-full bg-white/15 p-2 text-white hover:bg-white/25"
          >
            <X className="h-5 w-5" />
          </button>
          <img
            src={resolveAssetUrl(prescription.imageUrl)}
            alt={prescription.code}
            className="max-h-[90vh] max-w-[94vw] rounded-2xl bg-white p-2 object-contain shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
    </div>
  );
}
