import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  FileText,
  ZoomIn,
  Download,
  QrCode,
  CheckCircle2,
  X,
  ExternalLink,
  Copy,
  Check,
  Store,
} from 'lucide-react';
import { api, formatDateTime, resolveAssetUrl } from '../lib/api.js';

export default function PrescriptionCard({ prescription, compact = false, showPharmacyLink = true }) {
  const [zoomOpen, setZoomOpen] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  const [qrData, setQrData] = useState(null);
  const [qrLoading, setQrLoading] = useState(false);
  const [copied, setCopied] = useState(false);

  if (!prescription) return null;

  async function openQr() {
    setQrOpen(true);
    if (!qrData) {
      setQrLoading(true);
      try {
        const res = await api.getPrescriptionQr(prescription.code);
        setQrData(res);
      } catch (err) {
        console.error(err);
      } finally {
        setQrLoading(false);
      }
    }
  }

  function copyCode() {
    navigator.clipboard?.writeText(prescription.code);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  return (
    <>
      <div
        className={`overflow-hidden rounded-2xl border border-indigo-200/80 bg-white shadow-sm ${
          compact ? 'max-w-xs' : 'w-full'
        }`}
      >
        <div className="flex items-center justify-between gap-2 border-b border-indigo-100 bg-gradient-to-r from-indigo-50 to-violet-50 px-3 py-2">
          <div className="flex items-center gap-2">
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-indigo-600 to-violet-600 text-white">
              <FileText className="h-3.5 w-3.5" />
            </div>
            <div>
              <div className="text-[9px] font-bold uppercase tracking-wider text-indigo-700">
                Paper Prescription
              </div>
              <div className="flex items-center gap-1 font-mono text-[11px] font-bold text-slate-800">
                {prescription.code}
                <button
                  type="button"
                  onClick={copyCode}
                  className="text-indigo-600 hover:text-indigo-900"
                >
                  {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                </button>
              </div>
            </div>
          </div>

          {prescription.dispensed ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-sky-100 px-2 py-0.5 text-[10px] font-bold text-sky-800">
              <CheckCircle2 className="h-3 w-3" />
              Dispensed
            </span>
          ) : (
            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
              Ready
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={() => setZoomOpen(true)}
          className="group relative block w-full overflow-hidden bg-slate-100 text-left"
        >
          <img
            src={resolveAssetUrl(prescription.imageUrl)}
            alt={`Prescription ${prescription.code}`}
            className={`w-full object-cover transition duration-300 group-hover:scale-[1.02] ${
              compact ? 'max-h-40' : 'max-h-64'
            }`}
          />
          <div className="absolute inset-0 flex items-center justify-center bg-indigo-950/0 transition group-hover:bg-indigo-950/25">
            <span className="inline-flex items-center gap-1 rounded-full bg-white/95 px-2.5 py-1 text-[11px] font-semibold text-slate-800 opacity-0 shadow transition group-hover:opacity-100">
              <ZoomIn className="h-3 w-3" />
              Zoom
            </span>
          </div>
        </button>

        <div className="space-y-2 p-3">
          {prescription.notes && (
            <p className="rounded-lg bg-slate-50 px-2.5 py-1.5 text-[11px] leading-relaxed text-slate-700">
              {prescription.notes}
            </p>
          )}
          <div className="flex items-center justify-between text-[10px] text-slate-400">
            <span>{prescription.doctorName}</span>
            <span>{formatDateTime(prescription.issuedAt)}</span>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={openQr}
              className="inline-flex items-center justify-center gap-1 rounded-lg bg-gradient-to-r from-indigo-600 to-violet-600 px-2.5 py-1.5 text-[11px] font-bold text-white transition hover:from-indigo-500 hover:to-violet-500"
            >
              <QrCode className="h-3 w-3" />
              Shop QR
            </button>
            <a
              href={resolveAssetUrl(prescription.imageUrl)}
              download={`MediPlus-${prescription.code}.jpg`}
              className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 transition hover:bg-slate-50"
            >
              <Download className="h-3 w-3" />
              Save
            </a>
          </div>
          {showPharmacyLink && (
            <Link
              to={`/pharmacy/${prescription.code}`}
              className="flex items-center justify-center gap-1 rounded-lg bg-indigo-50 px-2.5 py-1.5 text-[11px] font-semibold text-indigo-700 transition hover:bg-indigo-100"
            >
              <Store className="h-3 w-3" />
              Medical Shop View
              <ExternalLink className="h-3 w-3" />
            </Link>
          )}
        </div>
      </div>

      {zoomOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/90 p-4 backdrop-blur-xs"
          onClick={() => setZoomOpen(false)}
        >
          <button
            type="button"
            onClick={() => setZoomOpen(false)}
            className="absolute right-4 top-4 rounded-full bg-white/15 p-2 text-white hover:bg-white/25"
          >
            <X className="h-5 w-5" />
          </button>
          <div
            className="max-h-[92vh] max-w-3xl overflow-auto rounded-2xl bg-white p-2 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <img
              src={resolveAssetUrl(prescription.imageUrl)}
              alt={prescription.code}
              className="max-h-[82vh] w-auto rounded-xl object-contain"
            />
          </div>
        </div>
      )}

      {qrOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-xs"
          onClick={() => setQrOpen(false)}
        >
          <div
            className="w-full max-w-xs rounded-2xl bg-white p-5 text-center shadow-2xl animate-slide-up"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-1 flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-600">
                Show at Medical Shop
              </span>
              <button
                type="button"
                onClick={() => setQrOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <h3 className="font-display text-base font-bold text-slate-900">
              Scan Prescription QR
            </h3>
            <div className="my-4 flex items-center justify-center rounded-xl bg-indigo-50/60 p-3">
              {qrLoading ? (
                <div className="flex h-44 w-44 items-center justify-center text-xs text-slate-500">
                  Generating...
                </div>
              ) : qrData?.qrDataUrl ? (
                <img
                  src={qrData.qrDataUrl}
                  alt={prescription.code}
                  className="h-44 w-44 rounded-lg bg-white p-1.5 shadow-sm"
                />
              ) : (
                <div className="text-xs text-rose-600">Unable to load QR.</div>
              )}
            </div>
            <div className="rounded-xl bg-slate-100 px-3 py-2 font-mono text-base font-bold text-indigo-700">
              {prescription.code}
            </div>
            <Link
              to={`/pharmacy/${prescription.code}`}
              onClick={() => setQrOpen(false)}
              className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 py-2 text-xs font-bold text-white"
            >
              <Store className="h-3.5 w-3.5" />
              Open Pharmacy Page
            </Link>
          </div>
        </div>
      )}
    </>
  );
}
